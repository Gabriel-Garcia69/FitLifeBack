import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../config/supabase.config';
import type { User } from '@supabase/supabase-js';

@Injectable()
export class AuthService {
  constructor(private supabaseService: SupabaseService) {}

  // REGISTRO de usuario
  async register(registerDto: { email: string; password: string; fullName: string }) {
    const { email, password, fullName } = registerDto;

    try {
      // 1. Crear usuario en Auth de Supabase
      const { data: authData, error: authError } = 
        await this.supabaseService.client.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName
            }
          }
        });

      if (authError) {
        throw new Error(`Error en registro: ${authError.message}`);
      }

      // 2. Verificar que user no sea null antes de usarlo
      if (authData.user) {
        try {
          const { error: userError } = 
            await this.supabaseService.client
              .from('users')
              .insert([
                {
                  id: authData.user.id,
                  email: authData.user.email,
                  full_name: fullName,
                  created_at: new Date().toISOString(),
                }
              ]);

          if (userError) {
            console.warn('⚠️ No se pudo crear perfil en tabla users:', userError.message);
          }
        } catch (dbError) {
          console.warn('⚠️ Error al crear perfil en tabla users:', dbError.message);
        }
      }

      return {
        message: 'Usuario registrado exitosamente',
        user: authData.user,
        session: authData.session
      };

    } catch (error) {
      throw new Error(`Error en registro: ${error.message}`);
    }
  }

  // LOGIN de usuario
  async login(loginDto: { email: string; password: string }) {
    const { email, password } = loginDto;

    try {
      const { data, error } = 
        await this.supabaseService.client.auth.signInWithPassword({
          email,
          password,
        });

      if (error) {
        throw new Error(`Error en login: ${error.message}`);
      }

      return data;
    } catch (error) {
      throw new Error(`Error en login: ${error.message}`);
    }
  }

  // LOGOUT de usuario
  async logout() {
    try {
      const { error } = await this.supabaseService.client.auth.signOut();
      
      if (error) {
        throw new Error(`Error en logout: ${error.message}`);
      }

      return { message: 'Logout exitoso' };
    } catch (error) {
      throw new Error(`Error en logout: ${error.message}`);
    }
  }

  // OBTENER USUARIO ACTUAL
  async getCurrentUser(user: User) {
    try {
      console.log('Usuario recibido en servicio:', user);
      
      if (!user) {
        throw new Error('Usuario no autenticado');
      }

      // Primero intentar obtener de la tabla users
      try {
        const { data: userData, error: userError } = await this.supabaseService.client
          .from('users')
          .select('*')
          .eq('id', user.id)
          .single();

        if (!userError && userData) {
          return userData;
        }
      } catch (dbError) {
        console.warn('No se pudo obtener datos de tabla users:', dbError.message);
      }

      // Si no hay datos en tabla users, usar datos del token con valores por defecto
      return {
        id: user.id,
        email: user.email || 'sin-email@ejemplo.com',
        full_name: user.user_metadata?.full_name || 'Usuario',
        created_at: user.created_at || new Date().toISOString()
      };

    } catch (error) {
      console.error('Error en getCurrentUser:', error.message);
      throw new Error(`Error al obtener usuario: ${error.message}`);
    }
  }

  // VERIFICAR SESIÓN
  async verifySession(accessToken: string) {
    try {
      const { data: { user }, error } = await this.supabaseService.client.auth.getUser(accessToken);
      
      if (error) {
        throw new Error(`Sesión inválida: ${error.message}`);
      }

      // Validar que user no sea null
      if (!user) {
        throw new Error('Usuario no encontrado en la sesión');
      }

      return user;
    } catch (error) {
      throw new Error(`Error verificando sesión: ${error.message}`);
    }
  }

  // OBTENER USUARIO DESDE TOKEN
  async getCurrentUserFromToken(accessToken: string) {
    try {
      const { data: { user }, error } = await this.supabaseService.client.auth.getUser(accessToken);
      
      if (error) {
        throw new Error(`Error obteniendo usuario: ${error.message}`);
      }

      // Validar que user no sea null
      if (!user) {
        throw new Error('Usuario no encontrado');
      }

      // Intentar obtener info adicional de la tabla users
      try {
        const { data: userData, error: dbError } = await this.supabaseService.client
          .from('users')
          .select('*')
          .eq('id', user.id)
          .single();

        if (!dbError && userData) {
          return userData;
        }
      } catch (dbError) {
        console.warn('No se pudo obtener datos adicionales de la tabla users:', dbError.message);
      }

      // Retornar datos básicos de auth
      return {
        id: user.id,
        email: user.email || 'sin-email@ejemplo.com',
        full_name: user.user_metadata?.full_name || 'Usuario',
        created_at: user.created_at || new Date().toISOString()
      };

    } catch (error) {
      throw new Error(`Error obteniendo usuario: ${error.message}`);
    }
  }

  // ACTUALIZAR PERFIL
  async updateProfile(userId: string, updates: any) {
    try {
      // Validar que userId no esté vacío
      if (!userId) {
        throw new Error('ID de usuario no proporcionado');
      }

      const { data, error } = await this.supabaseService.client
        .from('users')
        .update(updates)
        .eq('id', userId)
        .select()
        .single();

      if (error) {
        throw new Error(`Error actualizando perfil: ${error.message}`);
      }

      return data;
    } catch (error) {
      throw new Error(`Error actualizando perfil: ${error.message}`);
    }
  }

  // MÉTODO AUXILIAR PARA VALIDAR USUARIO
  private validateUserExists(user: any): user is NonNullable<typeof user> {
    return user !== null && user !== undefined;
  }
}