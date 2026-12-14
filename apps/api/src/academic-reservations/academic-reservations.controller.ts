import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, type UserRole } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AcademicReservationsService } from './academic-reservations.service';
import {
  CreateAcademicReservationDto,
  CreateAcademicResourceDto,
  UpdateAcademicResourceDto,
} from './dto/academic-reservations.dto';

type AuthenticatedRequest = {
  user: { id: string; role: UserRole };
};

@Controller('academic')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AcademicReservationsController {
  constructor(private readonly service: AcademicReservationsService) {}

  @Get('resources')
  @Roles('manager', 'lead', 'worker', 'administrative')
  listResources() {
    return this.service.listResources();
  }

  @Get('resources/manage')
  @Roles('manager', 'administrative')
  listManagedResources() {
    return this.service.listManagedResources();
  }

  @Post('resources')
  @Roles('manager', 'administrative')
  createResource(@Body() dto: CreateAcademicResourceDto) {
    return this.service.createResource(dto);
  }

  @Patch('resources/:id')
  @Roles('manager', 'administrative')
  updateResource(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAcademicResourceDto,
  ) {
    return this.service.updateResource(id, dto);
  }

  @Delete('resources/:id')
  @Roles('manager', 'administrative')
  deleteResource(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteResource(id);
  }

  @Get('reservations')
  @Roles('manager', 'lead', 'worker', 'administrative')
  listReservations(
    @Query('from') from: string,
    @Query('to') to: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.service.listReservations(from, to, request.user);
  }

  @Post('reservations')
  @Roles('manager', 'lead', 'worker', 'administrative')
  createReservation(
    @Body() dto: CreateAcademicReservationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.service.createReservation(dto, request.user);
  }

  @Delete('reservations/:id')
  @Roles('manager', 'lead', 'worker', 'administrative')
  cancelReservation(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.service.cancelReservation(id, request.user);
  }
}
