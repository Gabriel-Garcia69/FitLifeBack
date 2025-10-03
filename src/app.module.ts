import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { SupabaseModule } from './shared/supabase/supabase.module';
import { WorkoutsModule } from './workouts/workouts.module';
import { RemindersModule } from './reminders/reminders.module';
import { NutritionModule } from './nutrition/nutrition.module';
import { PushNotificationsModule } from './push-notifications/push-notifications.module';
import { WebPushService } from './config/webpush.config';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    SupabaseModule, 
    AuthModule, 
    WorkoutsModule, 
    RemindersModule, 
    NutritionModule, 
    PushNotificationsModule,
    NotificationsModule
  ],
  controllers: [AppController],
  providers: [AppService, WebPushService],
})
export class AppModule {}