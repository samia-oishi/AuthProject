'use client';

import { useQuery } from '@tanstack/react-query';
import { getProfile } from './profile.api';

export const PROFILE_QUERY_KEY = ['profile'] as const;

/** The signed-in user's profile: data is { profile } once loaded. */
export function useProfile() {
  return useQuery({ queryKey: PROFILE_QUERY_KEY, queryFn: getProfile });
}
