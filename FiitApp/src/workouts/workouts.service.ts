import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../config/supabase.config';
import { AssignPlanDto } from './dto/assign-plan.dto';
import { GenerateWorkoutDto } from './dto/generate-workout.dto';
import { UpdateProgressDto } from './dto/update-progress.dto';
import { WorkoutFiltersDto } from './dto/workout-filters.dto';

// Interfaces para tipado
interface PlanExercise {
  exercise_id: string;
  day_number: number;
  exercise_order: number;
  sets: number;
  reps?: number;
  duration_seconds?: number;
  rest_seconds: number;
  exercise_name?: string;
}

interface ExerciseFromJson {
  name: string;
  sets: number;
  reps?: number;
  duration_seconds?: number;
  rest_seconds?: number;
}

interface DayExercises {
  day?: number;
  exercises: ExerciseFromJson[];
}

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
      console.log(`Asignando plan ${planId} a usuario ${userId}`);

      // 1. Obtener información del plan
      const { data: plan, error: planInfoError } = 
        await this.supabaseService.client
          .from('workout_plans')
          .select('*')
          .eq('id', planId)
          .single();

      if (planInfoError || !plan) {
        throw new Error(`Plan no encontrado: ${planInfoError?.message}`);
      }

      console.log(`Plan encontrado: ${plan.name}`);

      // 2. Intentar obtener ejercicios desde plan_exercises
      const { data: planExercises, error: planError } = 
        await this.supabaseService.client
          .from('plan_exercises')
          .select('*')
          .eq('plan_id', planId);

      console.log(`Plan exercises encontrados: ${planExercises?.length || 0}`);

      // 3. Si no hay ejercicios en plan_exercises, usar datos del JSON del plan
      let exercisesToAssign: PlanExercise[] = [];

      if (!planExercises || planExercises.length === 0) {
        console.log('No hay plan_exercises, extrayendo del JSON del plan');
        
        const exercisesJson = plan.exercises as DayExercises[] || [];
        
        if (!Array.isArray(exercisesJson) || exercisesJson.length === 0) {
          throw new Error('Este plan no tiene ejercicios configurados');
        }

        // IMPORTANTE: Ahora usa await para la búsqueda dinámica
        exercisesToAssign = await this.extractExercisesFromPlanJson(exercisesJson);
        console.log(`Extraidos ${exercisesToAssign.length} ejercicios del JSON`);
      } else {
        exercisesToAssign = planExercises as PlanExercise[];
        console.log(`Usando ${exercisesToAssign.length} ejercicios de plan_exercises`);
      }

      if (exercisesToAssign.length === 0) {
        throw new Error('No se pudieron obtener ejercicios para este plan');
      }

      // 4. Crear la rutina del usuario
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

      console.log(`User workout creado: ${userWorkout.id}`);

      // 5. Crear ejercicios del usuario
      const userExercises = exercisesToAssign.map(ex => ({
        user_workout_id: userWorkout.id,
        exercise_id: ex.exercise_id,
        day_number: ex.day_number || 1,
        exercise_order: ex.exercise_order || 1,
        sets: ex.sets || 3,
        reps: ex.reps,
        duration_seconds: ex.duration_seconds,
        rest_seconds: ex.rest_seconds || 60,
        is_completed: false
      }));

      console.log(`Insertando ${userExercises.length} ejercicios de usuario`);

      const { error: insertError } = await this.supabaseService.client
        .from('user_workout_exercises')
        .insert(userExercises);

      if (insertError) {
        console.log('Error insertando ejercicios:', insertError);
        throw new Error(`Error asignando ejercicios: ${insertError.message}`);
      }

      console.log('Plan asignado exitosamente');

      return {
        success: true,
        message: 'Plan asignado exitosamente',
        data: {
          ...userWorkout,
          exercises_count: userExercises.length
        }
      };

    } catch (error) {
      console.log('Error en assignPlanToUser:', error);
      throw new BadRequestException(`Error asignando plan: ${error.message}`);
    }
  }

  // Método refactorizado para extraer ejercicios del JSON de manera dinámica
  private async extractExercisesFromPlanJson(exercisesJson: DayExercises[]): Promise<PlanExercise[]> {
    const exercises: PlanExercise[] = [];
    
    for (const dayData of exercisesJson) {
      if (dayData.exercises && Array.isArray(dayData.exercises)) {
        for (let exerciseIndex = 0; exerciseIndex < dayData.exercises.length; exerciseIndex++) {
          const exercise = dayData.exercises[exerciseIndex];
          
          // Buscar el ejercicio real por nombre en la base de datos
          const exerciseId = await this.findExerciseByName(exercise.name);
          
          exercises.push({
            exercise_id: exerciseId,
            day_number: dayData.day || (exercisesJson.indexOf(dayData) + 1),
            exercise_order: exerciseIndex + 1,
            sets: exercise.sets || 3,
            reps: exercise.reps,
            duration_seconds: exercise.duration_seconds,
            rest_seconds: exercise.rest_seconds || 60,
            exercise_name: exercise.name
          });
        }
      }
    }
    
    return exercises;
  }

  // Nuevo método para buscar ejercicios dinámicamente por nombre
  private async findExerciseByName(exerciseName: string): Promise<string> {
    try {
      console.log(`Buscando ejercicio por nombre: "${exerciseName}"`);
      
      // Buscar ejercicio exacto por nombre
      let { data: exercise, error } = await this.supabaseService.client
        .from('exercises')
        .select('id, name')
        .eq('name', exerciseName)
        .single();

      if (!error && exercise) {
        console.log(`Ejercicio encontrado: ${exercise.name} -> ${exercise.id}`);
        return exercise.id;
      }

      // Si no se encuentra exacto, buscar por nombre similar (case insensitive)
      const { data: similarExercises, error: similarError } = await this.supabaseService.client
        .from('exercises')
        .select('id, name')
        .ilike('name', `%${exerciseName}%`);

      if (!similarError && similarExercises && similarExercises.length > 0) {
        console.log(`Ejercicio similar encontrado: ${similarExercises[0].name} -> ${similarExercises[0].id}`);
        return similarExercises[0].id;
      }

      // Si no existe, crear un ejercicio básico automáticamente
      console.log(`Ejercicio "${exerciseName}" no encontrado, creando uno nuevo`);
      return await this.createMissingExercise(exerciseName);

    } catch (error) {
      console.log(`Error buscando ejercicio "${exerciseName}":`, error);
      return await this.createMissingExercise(exerciseName);
    }
  }

  // Método para crear ejercicios faltantes automáticamente
  private async createMissingExercise(exerciseName: string): Promise<string> {
    try {
      const newExercise = {
        name: exerciseName,
        description: `Ejercicio de ${exerciseName}`,
        muscle_groups: ['general'], // Grupo muscular genérico
        equipment: 'peso_corporal',
        difficulty_level: 'beginner',
        instructions: `Realizar ${exerciseName} según las especificaciones del plan`,
        calories_per_minute: 5.0
      };

      const { data, error } = await this.supabaseService.client
        .from('exercises')
        .insert(newExercise)
        .select('id')
        .single();

      if (error) {
        console.log(`Error creando ejercicio "${exerciseName}":`, error);
        // Fallback: generar ID temporal
        return `temp-${exerciseName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
      }

      console.log(`Ejercicio "${exerciseName}" creado exitosamente con ID: ${data.id}`);
      return data.id;

    } catch (error) {
      console.log(`Error creando ejercicio "${exerciseName}":`, error);
      return `temp-${exerciseName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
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

  async getWorkoutSession(userId: string, workoutId: string, dayNumber?: number) {
    try {
      console.log(`Obteniendo sesión para usuario: ${userId}, workout: ${workoutId}, día: ${dayNumber}`);

      const { data: workout, error: workoutError } = 
        await this.supabaseService.client
          .from('user_workouts')
          .select('*')
          .eq('id', workoutId)
          .eq('user_id', userId)
          .single();

      if (workoutError || !workout) {
        console.log('Error workout:', workoutError);
        throw new NotFoundException('Rutina no encontrada o no pertenece al usuario');
      }

      console.log('Workout encontrado:', workout.name);

      const currentDay = dayNumber || workout.current_day;
      console.log(`Día a obtener: ${currentDay}`);

      const { data: userExercises, error: exercisesError } = 
        await this.supabaseService.client
          .from('user_workout_exercises')
          .select('*')
          .eq('user_workout_id', workoutId)
          .eq('day_number', currentDay)
          .order('exercise_order');

      if (exercisesError) {
        console.log('Error user exercises:', exercisesError);
        throw new Error(`Error obteniendo ejercicios del usuario: ${exercisesError.message}`);
      }

      if (!userExercises || userExercises.length === 0) {
        console.log(`No hay ejercicios para el día ${currentDay}`);
        throw new NotFoundException(`No hay ejercicios para el día ${currentDay}`);
      }

      console.log(`${userExercises.length} ejercicios encontrados para el día`);

      const exerciseIds = userExercises.map(ex => ex.exercise_id).filter(id => id);
      console.log('IDs de ejercicios:', exerciseIds);

      if (exerciseIds.length === 0) {
        console.log('No hay IDs de ejercicios válidos');
        return this.createDummySession(workout, userExercises, currentDay);
      }

      const { data: exercisesInfo, error: exercisesInfoError } = 
        await this.supabaseService.client
          .from('exercises')
          .select('*')
          .in('id', exerciseIds);

      console.log('Exercises info error:', exercisesInfoError);
      console.log('Exercises info data:', exercisesInfo?.length || 0, 'elementos');

      if (exercisesInfoError || !exercisesInfo || exercisesInfo.length === 0) {
        console.log('Tabla exercises vacía o error, creando datos dummy');
        return this.createDummySession(workout, userExercises, currentDay);
      }

      console.log('Construyendo respuesta con datos reales');
      return this.buildRealSession(workout, userExercises, exercisesInfo, currentDay);

    } catch (error) {
      console.log('Error en getWorkoutSession:', error);
      throw new BadRequestException(`Error obteniendo sesión: ${error.message}`);
    }
  }

  // Método para crear sesión con datos dummy (fallback seguro)
  private createDummySession(workout: any, userExercises: any[], currentDay: number) {
    console.log('Creando sesión con datos dummy');
    
    const totalExercises = userExercises.length;
    const completedExercises = userExercises.filter(ex => ex.is_completed).length;

    const sessionExercises = userExercises.map((ex, index) => ({
      id: ex.exercise_id || `dummy-${index}`,
      exerciseOrder: ex.exercise_order,
      name: `Ejercicio ${ex.exercise_order}`,
      sets: ex.sets || 3,
      reps: ex.reps || 12,
      durationSeconds: ex.duration_seconds || null,
      restSeconds: ex.rest_seconds || 60,
      instructions: 'Instrucciones por definir en la base de datos',
      demoVideoUrl: null,
      muscleGroups: ['general'],
      equipment: 'peso_corporal',
      caloriesPerMinute: 5,
      completed: ex.is_completed || false,
      completedSets: ex.completed_sets || 0,
      completedReps: ex.completed_reps || 0,
      completedWeight: ex.completed_weight || 0,
      notes: ex.notes || '',
      isCurrentExercise: index === 0 && !ex.is_completed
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
          estimatedDurationMinutes: totalExercises * 8,
          currentExerciseIndex: 0,
          status: completedExercises === 0 ? 'ready' : 'in_progress',
          progress: Math.round((completedExercises / totalExercises) * 100)
        },
        exercises: sessionExercises
      }
    };
  }

  // Método para construir sesión con datos reales
  private buildRealSession(workout: any, userExercises: any[], exercisesInfo: any[], currentDay: number) {
    console.log('Construyendo sesión con datos reales');
    
    const totalExercises = userExercises.length;
    const completedExercises = userExercises.filter(ex => ex.is_completed).length;
    
    const nextExerciseIndex = userExercises.findIndex(ex => !ex.is_completed);
    const currentExerciseIndex = nextExerciseIndex !== -1 ? nextExerciseIndex : 0;

    const sessionExercises = userExercises.map((ex, index) => {
      const exerciseInfo = exercisesInfo.find(e => e.id === ex.exercise_id);
      
      if (!exerciseInfo) {
        console.log(`No se encontró info para ejercicio ${ex.exercise_id}`);
      }

      return {
        id: ex.exercise_id,
        exerciseOrder: ex.exercise_order,
        name: exerciseInfo?.name || `Ejercicio ${ex.exercise_order}`,
        sets: ex.sets,
        reps: ex.reps,
        durationSeconds: ex.duration_seconds,
        restSeconds: ex.rest_seconds,
        instructions: exerciseInfo?.instructions || 'Instrucciones por definir',
        demoVideoUrl: exerciseInfo?.demo_video_url || null,
        muscleGroups: exerciseInfo?.muscle_groups || ['general'],
        equipment: exerciseInfo?.equipment || 'peso_corporal',
        caloriesPerMinute: exerciseInfo?.calories_per_minute || 5,
        completed: ex.is_completed,
        completedSets: ex.completed_sets || 0,
        completedReps: ex.completed_reps || 0,
        completedWeight: ex.completed_weight || 0,
        notes: ex.notes || '',
        isCurrentExercise: index === currentExerciseIndex
      };
    });

    const estimatedDuration = userExercises.reduce((total, ex) => {
      const exerciseTime = (ex.sets * (ex.reps ? 1 : (ex.duration_seconds || 30) / 60)) + 
                          (ex.sets * (ex.rest_seconds || 60) / 60);
      return total + exerciseTime;
    }, 0);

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
          status: completedExercises === 0 ? 'ready' : 
                  completedExercises === totalExercises ? 'completed' : 'in_progress',
          progress: Math.round((completedExercises / totalExercises) * 100)
        },
        exercises: sessionExercises
      }
    };
  }
}
