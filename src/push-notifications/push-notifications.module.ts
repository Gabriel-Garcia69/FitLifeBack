import { Module } from '@nestjs/common';
import { PushNotificationsService } from './push-notifications.service';
import { PushNotificationsController } from './push-notifications.controller';
import { WebPushService } from '../config/webpush.config';
import { SupabaseService } from '../config/supabase.config';

@Module({
  controllers: [PushNotificationsController],
  providers: [PushNotificationsService, WebPushService, SupabaseService],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}