ALTER TABLE "password_resets" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "password_resets" CASCADE;--> statement-breakpoint
ALTER TABLE "email_outbox" DROP CONSTRAINT "email_outbox_template_check";--> statement-breakpoint
DROP INDEX "pending_signups_email_idx";--> statement-breakpoint
DROP INDEX "otp_codes_pending_signup_id_idx";--> statement-breakpoint
ALTER TABLE "pending_signups" ADD COLUMN "username" varchar(30) NOT NULL;--> statement-breakpoint
ALTER TABLE "pending_signups" ADD COLUMN "bio" varchar(280);--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "is_active";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "failed_attempts";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "lock_count";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "locked_until";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "password_changed_at";--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN "remember_me";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "display_name";--> statement-breakpoint
ALTER TABLE "pending_signups" ADD CONSTRAINT "pending_signups_email_unique" UNIQUE("email");--> statement-breakpoint
ALTER TABLE "otp_codes" ADD CONSTRAINT "otp_codes_pending_signup_id_unique" UNIQUE("pending_signup_id");--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_template_check" CHECK ("email_outbox"."template" in ('signup_otp'));