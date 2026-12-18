import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  LessThan,
  MoreThan,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AcademicResourceEntity } from '../database/entities/academic-resource.entity';
import { AcademicResourceReservationEntity } from '../database/entities/academic-resource-reservation.entity';
import { AcademicPrintRequestEntity } from '../database/entities/academic-print-request.entity';
import type { UserRole } from '../database/entities/user.entity';
import {
  availableResourceUnits,
  maxConcurrentReservations,
  type ReservationInterval,
} from './booking-availability';
import { isWithinCubicleHours, weeklyIntervals } from './booking-schedule';
import {
  CreateAcademicReservationDto,
  CreateAcademicPrintRequestDto,
  CreateAcademicResourceDto,
  UpdateAcademicResourceDto,
} from './dto/academic-reservations.dto';

type RequestUser = {
  id: string;
  role: UserRole;
};

const canManageAcademicReservations = (user: RequestUser) =>
  user.role === 'manager' || user.role === 'administrative';

function todayInMexicoCity() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

@Injectable()
export class AcademicReservationsService {
  constructor(
    @InjectRepository(AcademicResourceEntity)
    private readonly resourcesRepository: Repository<AcademicResourceEntity>,
    @InjectRepository(AcademicResourceReservationEntity)
    private readonly reservationsRepository: Repository<AcademicResourceReservationEntity>,
    @InjectRepository(AcademicPrintRequestEntity)
    private readonly printRequestsRepository: Repository<AcademicPrintRequestEntity>,
    private readonly dataSource: DataSource,
  ) {}

  listResources() {
    return this.resourcesRepository.find({
      where: { isActive: true },
      order: { location: 'ASC', name: 'ASC' },
    });
  }

  listManagedResources() {
    return this.resourcesRepository.find({
      order: { location: 'ASC', name: 'ASC' },
    });
  }

  async createResource(dto: CreateAcademicResourceDto) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Escribe el nombre del recurso');
    }

    try {
      return await this.resourcesRepository.save(
        this.resourcesRepository.create({
          name,
          location: dto.location?.trim() || null,
          quantity: dto.quantity,
          isActive: true,
        }),
      );
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        error.driverError?.code === '23505'
      ) {
        throw new ConflictException('Ya existe un recurso con ese nombre en esa sede');
      }
      throw error;
    }
  }

  async updateResource(id: string, dto: UpdateAcademicResourceDto) {
    if (
      dto.name === undefined &&
      dto.location === undefined &&
      dto.quantity === undefined &&
      dto.isActive === undefined
    ) {
      throw new BadRequestException('No hay cambios para guardar');
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const resource = await manager.findOne(AcademicResourceEntity, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!resource) {
          throw new NotFoundException('No se encontró el recurso');
        }

        if (dto.name !== undefined) {
          const name = dto.name.trim();
          if (!name) {
            throw new BadRequestException('Escribe el nombre del recurso');
          }
          resource.name = name;
        }

        if (dto.location !== undefined) {
          resource.location = dto.location;
        }

        if (dto.quantity !== undefined) {
          const reservations = await manager.find(
            AcademicResourceReservationEntity,
            {
              where: {
                resourceId: id,
                status: 'confirmed',
                endAt: MoreThan(new Date()),
              },
            },
          );
          const maximumInUse = maxConcurrentReservations(reservations);
          if (dto.quantity < maximumInUse) {
            throw new ConflictException(
              `No puedes reducir el inventario a menos de ${maximumInUse}; hay reservas futuras que lo requieren`,
            );
          }
          resource.quantity = dto.quantity;
        }

        if (dto.isActive !== undefined) {
          if (!dto.isActive && resource.isActive) {
            const reservations = await manager.find(
              AcademicResourceReservationEntity,
              {
                where: {
                  resourceId: id,
                  status: 'confirmed',
                  endAt: MoreThan(new Date()),
                },
              },
            );
            if (reservations.length > 0) {
              throw new ConflictException(
                'No puedes ocultar un recurso con reservas futuras',
              );
            }
          }
          resource.isActive = dto.isActive;
        }

        return manager.save(resource);
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        error.driverError?.code === '23505'
      ) {
        throw new ConflictException(
          'Ya existe un recurso con ese nombre en esa sede',
        );
      }
      throw error;
    }
  }

  async deleteResource(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const resource = await manager.findOne(AcademicResourceEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!resource) {
        throw new NotFoundException('No se encontró el recurso');
      }

      const reservationCount = await manager.count(
        AcademicResourceReservationEntity,
        { where: { resourceId: id } },
      );
      if (reservationCount > 0) {
        throw new ConflictException(
          'No puedes eliminar un recurso con historial de reservas; puedes ocultarlo',
        );
      }

      await manager.remove(resource);
      return { id };
    });
  }

  async listReservations(
    fromValue: string,
    toValue: string,
    user: RequestUser,
  ) {
    const from = this.parseDate(fromValue, 'from');
    const to = this.parseDate(toValue, 'to');
    if (to <= from) {
      throw new BadRequestException('El rango de fechas no es válido');
    }
    if (to.getTime() - from.getTime() > 62 * 24 * 60 * 60 * 1000) {
      throw new BadRequestException('Consulta un periodo de hasta 62 días');
    }

    const reservations = await this.reservationsRepository.find({
      where: {
        status: 'confirmed',
        startAt: LessThan(to),
        endAt: MoreThan(from),
      },
      relations: { resource: true, user: true },
      order: { startAt: 'ASC' },
    });

    return reservations.map((reservation) => {
      const isMine = reservation.userId === user.id;
      const canManage = canManageAcademicReservations(user);
      const canViewDetails = isMine || canManage;
      return {
        id: reservation.id,
        resourceId: reservation.resourceId,
        resourceName: reservation.resource.name,
        startAt: reservation.startAt,
        endAt: reservation.endAt,
        isMine,
        reservedBy: reservation.user.fullName,
        ...(canViewDetails
          ? {
              className: reservation.className,
              notes: reservation.notes,
            }
          : {}),
      };
    });
  }

  async createReservation(dto: CreateAcademicReservationDto, user: RequestUser) {
    if (user.role === 'administrative') {
      throw new ForbiddenException(
        'El personal administrativo no puede apartar material',
      );
    }

    const startAt = this.parseDate(dto.startAt, 'startAt');
    const endAt = this.parseDate(dto.endAt, 'endAt');
    if (startAt <= new Date()) {
      throw new BadRequestException('El horario debe comenzar en el futuro');
    }
    if (endAt <= startAt) {
      throw new BadRequestException('La hora de término debe ser posterior al inicio');
    }

    const className = dto.className?.trim() ?? '';

    return this.dataSource.transaction(async (manager) => {
      const resource = await manager.findOne(AcademicResourceEntity, {
        where: { id: dto.resourceId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!resource) {
        throw new NotFoundException('El recurso no está disponible');
      }

      // Los cubículos y las pantallas por piso respetan el horario de la sede.
      if (resource.location && !isWithinCubicleHours(startAt, endAt)) {
        throw new BadRequestException(
          'Se aparta de 8:00 a 20:00, en bloques de media hora',
        );
      }

      const intervals = weeklyIntervals(startAt, endAt, dto.repeatWeeks ?? 1);
      const busyDates: string[] = [];
      for (const interval of intervals) {
        const reservations = await manager.find(
          AcademicResourceReservationEntity,
          {
            where: {
              resourceId: resource.id,
              status: 'confirmed',
              startAt: LessThan(interval.endAt),
              endAt: MoreThan(interval.startAt),
            },
          },
        );
        const availableUnits = availableResourceUnits(
          resource.quantity,
          reservations,
          interval.startAt,
          interval.endAt,
        );
        if (availableUnits === 0) {
          busyDates.push(
            interval.startAt.toLocaleDateString('es-MX', {
              timeZone: 'America/Mexico_City',
              day: 'numeric',
              month: 'short',
            }),
          );
        }
      }
      // O se aparta toda la serie o nada.
      if (busyDates.length > 0) {
        throw new ConflictException(
          `El recurso ya está apartado en ese horario (${busyDates.join(', ')}). No se apartó ninguna fecha.`,
        );
      }

      const [saved] = await manager.save(
        intervals.map((interval) =>
          manager.create(AcademicResourceReservationEntity, {
            resourceId: resource.id,
            userId: user.id,
            ...interval,
            className,
            notes: dto.notes?.trim() || null,
            status: 'confirmed',
          }),
        ),
      );
      return {
        count: intervals.length,
        id: saved.id,
        resourceId: resource.id,
        resourceName: resource.name,
        startAt: saved.startAt,
        endAt: saved.endAt,
        className: saved.className,
        notes: saved.notes,
        isMine: true,
      };
    });
  }

  async cancelReservation(id: string, user: RequestUser) {
    const reservation = await this.reservationsRepository.findOne({
      where: { id },
    });
    if (!reservation) {
      throw new NotFoundException('No se encontró la reserva');
    }
    if (!canManageAcademicReservations(user) && reservation.userId !== user.id) {
      throw new ForbiddenException('Solo puedes cancelar tus propias reservas');
    }
    if (reservation.status !== 'confirmed') {
      throw new ConflictException('La reserva ya fue cancelada');
    }
    if (reservation.startAt <= new Date()) {
      throw new ConflictException('No se puede cancelar una reserva que ya inició');
    }

    reservation.status = 'cancelled';
    await this.reservationsRepository.save(reservation);
    return { id: reservation.id, status: reservation.status };
  }

  async createPrintRequest(
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    dto: CreateAcademicPrintRequestDto,
    user: RequestUser,
  ) {
    const fileName = file.originalname.trim();
    if (!fileName) {
      throw new BadRequestException('El archivo debe tener un nombre');
    }
    if (fileName.length > 255) {
      throw new BadRequestException('El nombre del archivo es demasiado largo');
    }
    if (dto.neededBy < todayInMexicoCity()) {
      throw new BadRequestException('La fecha requerida no puede estar en el pasado');
    }

    const saved = await this.printRequestsRepository.save(
      this.printRequestsRepository.create({
        requestedById: user.id,
        quantity: dto.quantity,
        neededBy: dto.neededBy,
        fileName,
        mimeType: file.mimetype,
        fileSize: file.size,
        fileData: file.buffer,
      }),
    );

    return {
      id: saved.id,
      quantity: saved.quantity,
      neededBy: saved.neededBy,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      fileSize: saved.fileSize,
      createdAt: saved.createdAt,
    };
  }

  async listPrintRequests() {
    const requests = await this.printRequestsRepository.find({
      relations: { requestedBy: true },
      order: { neededBy: 'ASC', createdAt: 'ASC' },
    });

    return requests.map((request) => ({
      id: request.id,
      quantity: request.quantity,
      neededBy: request.neededBy,
      fileName: request.fileName,
      mimeType: request.mimeType,
      fileSize: request.fileSize,
      requestedBy: request.requestedBy.fullName,
      createdAt: request.createdAt,
    }));
  }

  async getPrintRequestFile(id: string) {
    const request = await this.printRequestsRepository
      .createQueryBuilder('request')
      .addSelect('request.fileData')
      .where('request.id = :id', { id })
      .getOne();
    if (!request) {
      throw new NotFoundException('No se encontró la solicitud de impresión');
    }
    return request;
  }

  async completePrintRequest(id: string) {
    const request = await this.printRequestsRepository.findOne({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException('No se encontró la solicitud de impresión');
    }
    await this.printRequestsRepository.remove(request);
    return { id };
  }

  private parseDate(value: string, field: string) {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) {
      throw new BadRequestException(`La fecha ${field} no es válida`);
    }
    return date;
  }
}
