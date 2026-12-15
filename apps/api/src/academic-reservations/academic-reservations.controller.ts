import {
  BadRequestException,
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
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, type UserRole } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AcademicReservationsService } from './academic-reservations.service';
import {
  CreateAcademicReservationDto,
  CreateAcademicPrintRequestDto,
  CreateAcademicResourceDto,
  UpdateAcademicResourceDto,
} from './dto/academic-reservations.dto';

type AuthenticatedRequest = {
  user: { id: string; role: UserRole };
};

const MAX_PRINT_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const PRINT_FILE_PATTERN = /\.(pdf|doc|docx|ppt|pptx|xls|xlsx|png|jpe?g)$/i;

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

  @Post('print-requests')
  @Roles('manager', 'lead', 'worker', 'administrative')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PRINT_FILE_SIZE_BYTES, files: 1 },
      fileFilter: (_request, file, callback) => {
        if (!PRINT_FILE_PATTERN.test(file.originalname)) {
          callback(
            new BadRequestException(
              'Usa un archivo PDF, Word, PowerPoint, Excel, PNG o JPG',
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  createPrintRequest(
    @UploadedFile()
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    @Body() dto: CreateAcademicPrintRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException('Selecciona el archivo que necesitas imprimir');
    }
    return this.service.createPrintRequest(file, dto, request.user);
  }

  @Get('print-requests/manage')
  @Roles('manager', 'administrative')
  listPrintRequests() {
    return this.service.listPrintRequests();
  }

  @Get('print-requests/:id/file')
  @Roles('manager', 'administrative')
  async downloadPrintRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const request = await this.service.getPrintRequestFile(id);
    const fallbackName =
      request.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') ||
      'archivo';
    response.setHeader('Content-Type', request.mimeType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(request.fileName)}`,
    );
    return response.send(request.fileData);
  }

  @Delete('print-requests/:id')
  @Roles('manager', 'administrative')
  completePrintRequest(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.completePrintRequest(id);
  }
}
