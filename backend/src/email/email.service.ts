import {
  Injectable,
  Inject,
  InternalServerErrorException,
  ServiceUnavailableException,
  NotFoundException,
} from '@nestjs/common';
import { EMAIL_DISPATCH_RESTRICTED } from '@/lib/services/email-service';
import { SendEmailDto } from './dto/send-email.dto';
import { EMAIL_LOG_REPOSITORY } from './email.constants';
import { CANDIDATE_REPOSITORY } from '../candidates/candidates.constants';
import { EmailLogRepository } from '@/lib/repositories/email-log-repository';
import { CandidateRepository } from '@/lib/repositories/candidate-repository';

export interface SendEmailResponse {
  sent: number;
  failed: number;
  skipped: number;
  results: Array<{
    candidateId: number;
    status: 'sent' | 'failed' | 'skipped';
    error?: string;
  }>;
}

@Injectable()
export class EmailService {
  constructor(
    @Inject(EMAIL_LOG_REPOSITORY)
    private readonly emailLogRepo: EmailLogRepository,
    @Inject(CANDIDATE_REPOSITORY)
    private readonly candidateRepo: CandidateRepository,
  ) {}

  async getLogsByCandidateId(candidateId: number) {
    try {
      const candidate = await this.candidateRepo.findById(candidateId);
      if (!candidate) {
        throw new NotFoundException(`Candidate with ID ${candidateId} not found.`);
      }
      return await this.emailLogRepo.findByCandidateId(candidateId);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      const message = error instanceof Error ? error.message : `Failed to fetch email logs for candidate ${candidateId}`;
      throw new InternalServerErrorException(message);
    }
  }

  async sendEmails(_dto: SendEmailDto): Promise<SendEmailResponse> {
    throw new ServiceUnavailableException(EMAIL_DISPATCH_RESTRICTED);
  }
}
