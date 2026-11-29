# Tenant data — MASNU-X

Tenant-owned datasets land here (timetable source files, seeds, exports). Current state: the live timetable edition (2026-27 أهلية) is extracted from the owner's Drive-hosted xlsx per `tenant.config.json` → `dataSources`; its validated JSON ships in `packages/shared/src/schedules/data/` (the platform consumes the shared package, so the deployment derives its data from there).
