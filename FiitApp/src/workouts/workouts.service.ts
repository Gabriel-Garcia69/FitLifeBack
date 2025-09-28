import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../config/supabase.config';
import { AssignPlanDto } from './dto/assign-plan.dto';
import { GenerateWorkoutDto } from './dto/generate-workout.dto';
import { UpdateProgressDto } from './dto/update-progress.dto';
import { WorkoutFiltersDto } from './dto/workout-filters.dto';

@Injectable()
export class WorkoutsService {
  constructor(private supabaseService: SupabaseService) {}

  async getAllPlans(filters?: WorkoutFiltersDto) {
    try {
      let query = this.supabaseService.client
        .from('workout_plans')
        .select('*');

      if (filters?.difficultyLevel) {
        query = query.eq('difficulty_level', filters.difficultyLevel);
      }
      if (filters?.focusArea) {
        query = query.eq('focus_area', filters.focusArea);
      }
      if (filters?.daysPerWeek) {
        query = query.eq('days_per_week', filters.daysPerWeek);
      }

      const { data, error } = await query;

      if (error) {
        throw new Error(`Error obteniendo planes: ${error.message}`);
      }

      return {
        success: true,
        data: data || []
      };
    } catch (error) {
      throw new BadRequestException(`Error obteniendo planes: ${error.message}`);
    }
  }

  async getPlanById(planId: string) {
    try {
      const { data: plan, error: planError } = await this.supabaseService.client
        .from('workout_plans')
        .select('*')
        .eq('id', planId)
        .single();

      if (planError) {
        throw new NotFoundException(`Plan no encontrado: ${planError.message}`);
      }

      const { data: rawExercises, error: rawError } = await this.supabaseService.client
        .from('plan_exercises')
        .select('*')
        .eq('plan_id', planId)
        .order('day_number, exercise_order');

      if (rawError) {
        console.error('Error obteniendo ejercicios:', rawError);
        return {
          success: true,
          data: { ...plan, plan_exercises: [] }
        };
      }

      const exerciseIds = rawExercises?.map(pe => pe.exercise_id) || [];
      const { data: exercises, error: exError } = await this.supabaseService.client
        .from('exercises')
        .select('*')
        .in('id', exerciseIds);

      const planExercises = rawExercises?.map(pe => ({
        ...pe,
        exercises: exercises?.find(e => e.id === pe.exercise_id) || null
      })) || [];

      return {
        success: true,
        data: { ...plan, plan_exercises: planExercises }
      };
    } catch (error) {
      throw new NotFoundException(`Plan no encontrado: ${error.message}`);
    }
  }

  async assignPlanToUser(userId: string, assignPlanDto: AssignPlanDto) {
    try {
      const { planId, startDate } = assignPlanDto;

      const { data: planExercises, error: planError } = 
        await this.supabaseService.client
          .from('plan_exercises')
          .select('*')
          .eq('plan_id', planId);

      if (planError || !planExercises || planExercises.length === 0) {
        throw new Error('Este plan no tiene ejercicios configurados');
      }

      const { data: plan, error: planInfoError } = 
        await this.supabaseService.client
          .from('workout_plans')
          .select('name')
          .eq('id', planId)
          .single();

      if (planInfoError) {
        throw new Error(`Plan no encontrado: ${planInfoError.message}`);
      }

      const { data: userWorkout, error: workoutError } = 
        await this.supabaseService.client
          .from('user_workouts')
          .insert({
            user_id: userId,
            plan_id: planId,
            name: plan.name,
            week_number: 1,
            is_custom: false,
            current_day: 1,
            current_exercise_index: 0,
            completed: false,
            start_date: startDate || new Date().toISOString(),
            created_at: new Date().toISOString()
          })
          .select()
          .single();

      if (workoutError) {
        throw new Error(`Error creando rutina: ${workoutError.message}`);
      }

      const userExercises = planExercises.map(pe => ({
        user_workout_id: userWorkout.id,
        exercise_id: pe.exercise_id,
        day_number: pe.day_number,
        exercise_order: pe.exercise_order,
        sets: pe.sets,
        reps: pe.reps,
        duration_seconds: pe.duration_seconds,
        rest_seconds: pe.rest_seconds,
        is_completed: false
      }));

      const { error: insertError } = await this.supabaseService.client
        .from('user_workout_exercises')
        .insert(userExercises);

      if (insertError) {
        throw new Error(`Error asignando ejercicios: ${insertError.message}`);
      }

      return {
        success: true,
        message: 'Plan asignado exitosamente',
        data: userWorkout
      };
    } catch (error) {
      throw new BadRequestException(`Error asignando plan: ${error.message}`);
    }
  }

  async getUserWorkouts(userId: string) {
    try {
      const { data, error } = await this.supabaseService.client
        .from('user_workouts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(`Error obteniendo rutinas: ${error.message}`);
      }

      return {
        success: true,
        data: data || []
      };
    } catch (error) {
      throw new BadRequestException(`Error obteniendo rutinas: ${error.message}`);
    }
  }

  async getTodayWorkout(userId: string, workoutId: string) {
    try {
      const { data: workout, error: workoutError } = 
        await this.supabaseService.client
          .from('user_workouts')
          .select('*')
          .eq('id', workoutId)
          .eq('user_id', userId)
          .single();

      if (workoutError) {
        throw new NotFoundException('Rutina no encontrada');
      }

      const { data: exercises, error: exercisesError } = 
        await this.supabaseService.client
          .from('user_workout_exercises')
          .select(`
            *,
            exercises (
              name,
              muscle_groups,
              instructions,
              demo_video_url
            )
          `)
          .eq('user_workout_id', workoutId)
          .eq('day_number', workout.current_day)
          .order('exercise_order');

      if (exercisesError) {
        throw new Error(`Error obteniendo ejercicios: ${exercisesError.message}`);
      }

      return {
        success: true,
        data: {
          workout,
          exercises: exercises || []
        }
      };
    } catch (error) {
      throw new BadRequestException(`Error obteniendo rutina del día: ${error.message}`);
    }
  }

  async generateCustomWorkout(userId: string, generateDto: GenerateWorkoutDto) {
    throw new BadRequestException('Generador de rutinas en desarrollo');
  }

  async updateProgress(userId: string, workoutId: string, progressDto: UpdateProgressDto) {
    throw new BadRequestException('Actualización de progreso en desarrollo');
  }
}