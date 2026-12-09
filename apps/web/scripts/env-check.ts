// Checks a production environment before deploying (docs/DEPLOYMENT.md):
//   vercel env pull .env.production.check --environment=production
//   pnpm --filter web env:check .env.production.check
// Prints only variable names and problems, never values. Exits 1 when something must be fixed.
import { checkProductionConfig } from "../src/server/config-check";

const file = process.argv[2];
if (file) process.loadEnvFile(file);

const { errors, warnings } = checkProductionConfig(process.env);
for (const warning of warnings) console.log(`warning: ${warning}`);
for (const error of errors) console.log(`error:   ${error}`);
console.log(
  errors.length
    ? `\n${errors.length} problem(s) to fix before deploying.`
    : `\nReady: no blocking problems${warnings.length ? `, ${warnings.length} warning(s)` : ""}.`,
);
process.exit(errors.length ? 1 : 0);
