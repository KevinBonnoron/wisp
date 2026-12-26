import { fieldErrorCode } from '@/lib/form-errors';
import { pb } from '@/lib/pb';
import type { UserRecord } from '@/lib/types';

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: UserRecord['role'];
}

export async function createUser(input: CreateUserInput): Promise<void> {
  await pb.collection<UserRecord>('users').create({ ...input, passwordConfirm: input.password });
}

export function isEmailTaken(error: unknown): boolean {
  return fieldErrorCode(error, 'email') === 'validation_not_unique';
}

export interface UpdateUserInput {
  name: string;
  email: string;
  role: UserRecord['role'];
  // Left empty, the password stays the same.
  password: string;
}

export async function updateUser(id: string, { password, ...input }: UpdateUserInput): Promise<void> {
  await pb.collection<UserRecord>('users').update(id, { ...input, ...(password ? { password, passwordConfirm: password } : {}) });
}

export type ProfileChanges = Partial<Pick<UserRecord, 'name' | 'email' | 'theme' | 'uiStyle' | 'region'>> & { avatar?: File };

export function updateProfile(id: string, changes: ProfileChanges): Promise<UserRecord> {
  return pb.collection<UserRecord>('users').update(id, changes);
}

export async function deleteUser(id: string): Promise<void> {
  await pb.collection<UserRecord>('users').delete(id);
}
