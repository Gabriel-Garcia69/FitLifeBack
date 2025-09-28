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
  try {
    const { data: workout, error: workoutError } = 
      await this.supabaseService.client
        .from('user_workouts')
        .select('*')
        .eq('id', workoutId)
        .eq('user_id', userId)
        .single();

    if (workoutError || !workout) {
      throw new NotFoundException('Rutina no encontrada o no pertenece al usuario');
    }

    for (const exerciseProgress of progressDto.exercises) {
      const updateData: any = {
        completed_at: new Date().toISOString(),
        is_completed: exerciseProgress.isCompleted
      };

      if (exerciseProgress.completedSets !== undefined) {
        updateData.completed_sets = exerciseProgress.completedSets;
      }
      if (exerciseProgress.completedReps !== undefined) {
        updateData.completed_reps = exerciseProgress.completedReps;
      }
      if (exerciseProgress.completedWeight !== undefined) {
        updateData.completed_weight = exerciseProgress.completedWeight;
      }
      if (exerciseProgress.notes) {
        updateData.notes = exerciseProgress.notes;
      }

      const { error: updateError } = await this.supabaseService.client
        .from('user_workout_exercises')
        .update(updateData)
        .eq('user_workout_id', workoutId)
        .eq('exercise_id', exerciseProgress.exerciseId)
        .eq('day_number', progressDto.dayNumber);

      if (updateError) {
        throw new Error(`Error actualizando ejercicio: ${updateError.message}`);
      }
    }

    const { data: dayExercises, error: dayError } = 
      await this.supabaseService.client
        .from('user_workout_exercises')
        .select('is_completed')
        .eq('user_workout_id', workoutId)
        .eq('day_number', progressDto.dayNumber);

    if (dayError) {
      throw new Error(`Error verificando progreso del día: ${dayError.message}`);
    }

    const allCompleted = dayExercises?.every(ex => ex.is_completed) || false;

    if (allCompleted) {
      const nextDay = progressDto.dayNumber + 1;
      
      const { data: nextDayExercises } = await this.supabaseService.client
        .from('user_workout_exercises')
        .select('id')
        .eq('user_workout_id', workoutId)
        .eq('day_number', nextDay)
        .limit(1);

      const currentDay = nextDayExercises && nextDayExercises.length > 0 ? nextDay : workout.current_day;

      const { error: advanceError } = await this.supabaseService.client
        .from('user_workouts')
        .update({ 
          current_day: currentDay,
          updated_at: new Date().toISOString()
        })
        .eq('id', workoutId);

      if (advanceError) {
        throw new Error(`Error avanzando día: ${advanceError.message}`);
      }
    }

    const { error: logError } = await this.supabaseService.client
      .from('workout_logs')
      .insert({
        user_id: userId,
        workout_id: workoutId,
        completed_date: new Date().toISOString().split('T')[0], 
        performance_metrics: {
          day_number: progressDto.dayNumber,
          exercises_completed: progressDto.exercises.filter(e => e.isCompleted).length,
          total_exercises: progressDto.exercises.length,
          session_notes: progressDto.sessionNotes
        },
        notes: progressDto.sessionNotes
      });

    if (logError) {
      console.warn('Error creando log de workout:', logError.message);
    }

    return {
      success: true,
      message: 'Progreso actualizado exitosamente',
      data: {
        dayCompleted: allCompleted,
        exercisesCompleted: progressDto.exercises.filter(e => e.isCompleted).length,
        totalExercises: progressDto.exercises.length
      }
    };

  } catch (error) {
    throw new BadRequestException(`Error actualizando progreso: ${error.message}`);
  }
}

// Agregar este método a workouts.service.ts
async getWorkoutSession(userId: string, workoutId: string, dayNumber?: number) {
  try {
    // 1. Verificar que la rutina pertenece al usuario
    const { data: workout, error: workoutError } = 
      await this.supabaseService.client
        .from('user_workouts')
        .select('*')
        .eq('id', workoutId)
        .eq('user_id', userId)
        .single();

    if (workoutError || !workout) {
      throw new NotFoundException('Rutina no encontrada o no pertenece al usuario');
    }

    // 2. Usar el día actual de la rutina si no se especifica
    const currentDay = dayNumber || workout.current_day;

    // 3. Obtener ejercicios del día específico con información detallada
    const { data: exercises, error: exercisesError } = 
      await this.supabaseService.client
        .from('user_workout_exercises')
        .select(`
          *,
          exercises (
            name,
            muscle_groups,
            equipment,
            instructions,
            demo_video_url,
            calories_per_minute
          )
        `)
        .eq('user_workout_id', workoutId)
        .eq('day_number', currentDay)
        .order('exercise_order');

    if (exercisesError) {
      throw new Error(`Error obteniendo ejercicios: ${exercisesError.message}`);
    }

    if (!exercises || exercises.length === 0) {
      throw new NotFoundException(`No hay ejercicios para el día ${currentDay}`);
    }

    // 4. Calcular estadísticas de la sesión
    const totalExercises = exercises.length;
    const completedExercises = exercises.filter(ex => ex.is_completed).length;
    const estimatedDuration = exercises.reduce((total, ex) => {
      const exerciseTime = (ex.sets * (ex.reps ? 1 : (ex.duration_seconds / 60))) + 
                          (ex.sets * (ex.rest_seconds / 60));
      return total + exerciseTime;
    }, 0);

    // 5. Determinar estado de la sesión
    let sessionStatus = 'ready';
    if (completedExercises > 0 && completedExercises < totalExercises) {
      sessionStatus = 'in_progress';
    } else if (completedExercises === totalExercises) {
      sessionStatus = 'completed';
    }

    // 6. Encontrar próximo ejercicio a realizar
    const nextExerciseIndex = exercises.findIndex(ex => !ex.is_completed);
    const currentExerciseIndex = nextExerciseIndex !== -1 ? nextExerciseIndex : 0;

    // 7. Estructurar ejercicios para la sesión
    const sessionExercises = exercises.map((ex, index) => ({
      id: ex.exercise_id,
      exerciseOrder: ex.exercise_order,
      name: ex.exercises.name,
      sets: ex.sets,
      reps: ex.reps,
      durationSeconds: ex.duration_seconds,
      restSeconds: ex.rest_seconds,
      instructions: ex.exercises.instructions,
      demoVideoUrl: ex.exercises.demo_video_url,
      muscleGroups: ex.exercises.muscle_groups,
      equipment: ex.exercises.equipment,
      caloriesPerMinute: ex.exercises.calories_per_minute,
      completed: ex.is_completed,
      completedSets: ex.completed_sets || 0,
      completedReps: ex.completed_reps || 0,
      completedWeight: ex.completed_weight || 0,
      notes: ex.notes,
      isCurrentExercise: index === currentExerciseIndex
    }));

    return {
      success: true,
      data: {
        session: {
          workoutId: workout.id,
          workoutName: workout.name,
          dayNumber: currentDay,
          weekNumber: workout.week_number,
          totalExercises,
          completedExercises,
          estimatedDurationMinutes: Math.round(estimatedDuration),
          currentExerciseIndex,
          status: sessionStatus,
          progress: Math.round((completedExercises / totalExercises) * 100)
        },
        exercises: sessionExercises
      }
    };

  } catch (error) {
    throw new BadRequestException(`Error obteniendo sesión: ${error.message}`);
  }
}
}