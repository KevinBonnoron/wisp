import { queryOptions } from '@tanstack/react-query';
import { type HttpDelegate, universalClient, withFetchDelegate, withMethods } from 'universal-client';

export interface RegistrationStatus {
  passwordEnabled: boolean;
  canRegister: boolean;
  providers: { name: string; displayName: string }[];
}

const registrationClient = universalClient(
  withFetchDelegate('/api/registration-status'),
  withMethods(({ delegate }: { delegate: HttpDelegate }) => ({
    getRegistrationStatus: () => delegate.get<RegistrationStatus>(''),
  })),
);

export const { getRegistrationStatus } = registrationClient;

export const registrationStatusQuery = queryOptions({ queryKey: ['registration-status'], queryFn: getRegistrationStatus, gcTime: 0 });

export function allowsPasswordAuth(status: RegistrationStatus | undefined) {
  return status?.passwordEnabled === true;
}
