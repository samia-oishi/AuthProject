'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { BioSchema, UsernameSchema, type Profile } from '@repo/contracts/shared/profile-fields.schema';
import type { UpdateProfileBody } from '@repo/contracts/profile/update-profile.types';
import { SESSION_QUERY_KEY } from '@/modules/signin/use-auth';
import { useSignedOutHandler } from '@/modules/signin/use-sign-out';
import { isApiError } from '@/shared/api-error';
import { Alert } from '@/shared/components/Alert';
import { Button } from '@/shared/components/Button';
import { Form } from '@/shared/components/Form';
import { SubmitButton } from '@/shared/components/SubmitButton';
import { TextAreaField } from '@/shared/components/TextAreaField';
import { TextField } from '@/shared/components/TextField';
import { applyFieldErrors, errorMessage } from '@/shared/form-errors';
import { PROFILE_QUERY_KEY } from './use-profile';
import { updateProfile } from './profile.api';
import { PROFILE_IDS } from './testids';

/** The form shows both fields, with the same rules as the backend (from packages/contracts). */
const ProfileFormSchema = z.object({
  username: UsernameSchema,
  bio: BioSchema.optional(),
});

/** Edit the profile. Only the fields you changed are sent (PATCH); the others stay the same. */
export function ProfileForm({ existing, onDone }: { existing: Profile; onDone: () => void }) {
  const queryClient = useQueryClient();
  const handleSignedOut = useSignedOutHandler();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, dirtyFields, isDirty },
  } = useForm({
    resolver: zodResolver(ProfileFormSchema),
    defaultValues: { username: existing.username, bio: existing.bio ?? '' },
  });

  const mutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (reply) => {
      queryClient.setQueryData(PROFILE_QUERY_KEY, { profile: reply.profile });
      queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY }); // the session holds the username
      toast.success('Profile saved.');
      onDone();
    },
    onError: (error) => {
      if (handleSignedOut(error)) return;
      if (isApiError(error, ERROR_CODES.USERNAME_TAKEN)) {
        setError('username', { type: 'server', message: error.message }, { shouldFocus: true });
        return;
      }
      if (isApiError(error, ERROR_CODES.BAD_REQUEST) && applyFieldErrors(error, setError)) return;
      setFormError(errorMessage(error));
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // Only what changed. dirtyFields = { bio: true } if only the bio was edited.
    const changed: UpdateProfileBody = {};
    if (dirtyFields.username) changed.username = values.username;
    if (dirtyFields.bio) changed.bio = values.bio;
    mutation.mutate(changed);
  });

  return (
    <Form onSubmit={onSubmit} testId={PROFILE_IDS.FORM}>
      {formError && (
        <Alert tone="danger" testId={PROFILE_IDS.ERROR}>
          {formError}
        </Alert>
      )}
      <TextField
        data-testid={PROFILE_IDS.USERNAME}
        label="Username"
        autoComplete="username"
        hint="3–30 characters: lowercase letters, numbers and _."
        error={errors.username?.message}
        {...register('username')}
      />
      <TextAreaField
        data-testid={PROFILE_IDS.BIO}
        label="Bio (optional)"
        hint="Up to 280 characters."
        error={errors.bio?.message}
        {...register('bio')}
      />
      <div className="flex gap-2">
        {/* Nothing changed → nothing to save. */}
        <SubmitButton pending={mutation.isPending} pendingText="Saving…" disabled={!isDirty} data-testid={PROFILE_IDS.SAVE}>
          Save changes
        </SubmitButton>
        <Button variant="secondary" onClick={onDone} data-testid={PROFILE_IDS.CANCEL}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}
