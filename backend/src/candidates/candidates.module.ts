import { CandidateReadController } from './candidate-read.controller';
import { CandidateReadRepository } from './candidate-read.repository';
import { Module } from '@nestjs/common';
import { CandidatesController } from './candidates.controller';
import { CandidatesService } from './candidates.service';
import { CANDIDATE_REPOSITORY } from './candidates.constants';
import { SupabaseCandidateRepository } from '@/lib/repositories/supabase-candidate-repository';

@Module({
  controllers: [CandidatesController, CandidateReadController],
  providers: [
    CandidatesService,
    CandidateReadRepository,
    {
      provide: CANDIDATE_REPOSITORY,
      useClass: SupabaseCandidateRepository,
    },
  ],
  exports: [CandidatesService, CANDIDATE_REPOSITORY],
})
export class CandidatesModule {}
