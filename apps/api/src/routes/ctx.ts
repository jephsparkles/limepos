import type { RequestHandler } from 'express';
import type { Repo } from '../repo/types';
import type { AuthAdmin } from '../auth-admin';
import type { IdentityVerifier } from '../auth';
export interface Ctx { repo: Repo; now: () => Date; auth: RequestHandler; authAdmin: AuthAdmin; identity: RequestHandler; identityVerifier: IdentityVerifier; platformAdmins: string[] }
