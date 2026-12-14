import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AcademicResourceEntity } from '../database/entities/academic-resource.entity';
import { AcademicResourceReservationEntity } from '../database/entities/academic-resource-reservation.entity';
import { AcademicReservationsController } from './academic-reservations.controller';
import { AcademicReservationsService } from './academic-reservations.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AcademicResourceEntity,
      AcademicResourceReservationEntity,
    ]),
  ],
  controllers: [AcademicReservationsController],
  providers: [AcademicReservationsService],
})
export class AcademicReservationsModule {}
