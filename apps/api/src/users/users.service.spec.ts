import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { UserEntity } from '../database/entities/user.entity';
import { TeamEntity } from '../database/entities/team.entity';
import { TeamMemberEntity } from '../database/entities/team-member.entity';
import { SpecialtyEntity } from '../database/entities/specialty.entity';

describe('UsersService', () => {
  let service: UsersService;
  let usersRepository: { find: jest.Mock };
  let teamMembersRepository: { find: jest.Mock };

  beforeEach(async () => {
    usersRepository = { find: jest.fn().mockResolvedValue([]) };
    teamMembersRepository = { find: jest.fn().mockResolvedValue([]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(UserEntity),
          useValue: usersRepository,
        },
        {
          provide: getRepositoryToken(TeamEntity),
          useValue: {},
        },
        {
          provide: getRepositoryToken(TeamMemberEntity),
          useValue: teamMembersRepository,
        },
        {
          provide: getRepositoryToken(SpecialtyEntity),
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('keeps administrative users out of the default operational list', async () => {
    await service.findAll();

    expect(usersRepository.find).toHaveBeenCalledWith({
      where: { role: expect.anything() },
    });
  });

  it('includes administrative users when management requests all roles', async () => {
    await service.findAll('all');

    expect(usersRepository.find).toHaveBeenCalledWith();
  });
});
