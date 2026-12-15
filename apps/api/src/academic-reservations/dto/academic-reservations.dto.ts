import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  Matches,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const ACADEMIC_RESOURCE_SITES = [
  'López Cotilla',
  'Américas',
  'Medicina',
] as const;

export class CreateAcademicResourceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsString()
  @IsIn(ACADEMIC_RESOURCE_SITES)
  location: (typeof ACADEMIC_RESOURCE_SITES)[number];

  @IsInt()
  @Min(1)
  @Max(500)
  quantity: number;
}

export class UpdateAcademicResourceDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @IsIn(ACADEMIC_RESOURCE_SITES)
  location?: (typeof ACADEMIC_RESOURCE_SITES)[number];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  quantity?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateAcademicReservationDto {
  @IsUUID()
  resourceId: string;

  @IsDateString()
  startAt: string;

  @IsDateString()
  endAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  className?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  repeatWeeks?: number;
}

export class CreateAcademicPrintRequestDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  quantity: number;

  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  neededBy: string;
}
