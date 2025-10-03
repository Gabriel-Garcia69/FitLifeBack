import { Controller, Get, UseGuards, Req, Query } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { SupabaseService } from '../config/supabase.config';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly supa: SupabaseService) {}

  @Get()
  async list(
    @Req() req,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number
  ) {
    const userId = req.user.id;
    const { data, error } = await this.supa.client
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset ?? 0, (offset ?? 0) + (limit ?? 20) - 1);

    if (error) throw error;
    return data;
  }
}
