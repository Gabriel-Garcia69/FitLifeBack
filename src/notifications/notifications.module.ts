import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { SupabaseService } from '../config/supabase.config';

@Module({
  controllers: [NotificationsController],
  providers: [SupabaseService],
  exports: [],
})
export class NotificationsModule {}
