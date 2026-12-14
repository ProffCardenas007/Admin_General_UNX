import { join } from 'path';

type MigrationModule = { run: () => Promise<void> };

const MIGRATION_SCRIPTS = [
  'migrate-dynamic-specialties.js',
  'migrate-administrative-role.js',
  'migrate-project-uniqueness.js',
  'migrate-task-activity.js',
  'migrate-task-timer.js',
  'migrate-task-completion-outcome.js',
  'migrate-created-by-ownership.js',
  'migrate-task-parent-links.js',
  'migrate-task-chains.js',
  'migrate-notifications.js',
  'migrate-class-schedule.js',
  'migrate-class-planning.js',
  'migrate-class-subjects.js',
  'migrate-task-update-timer.js',
  'migrate-time-extensions.js',
  'migrate-work-plans.js',
  'migrate-messaging.js',
  'migrate-semester-evaluations.js',
  'migrate-evaluation-cards.js',
  'migrate-task-approval.js',
  'migrate-material-planning.js',
  'migrate-academic-reservations.js',
];

export async function runStartupMigrations() {
  for (const script of MIGRATION_SCRIPTS) {
    const scriptPath = join(__dirname, '..', 'scripts', script);
    const { run } = require(scriptPath) as MigrationModule;
    await run();
  }
}
