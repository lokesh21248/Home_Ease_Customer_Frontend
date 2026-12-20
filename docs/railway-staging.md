# Railway staging
1. Set actual staging endpoints from the backend deployment in EAS preview environment; see .env.railway.example. Do not put JWT, database or Redis secrets in EXPO_PUBLIC_ variables.
2. Core REST: https://<core>/api/v1; Tracking REST: https://<tracking>/api/v1; WebSocket: wss://<core>/ws.
3. Run npm ci, npm run test:tracking, npx tsc --noEmit, npx expo lint.
4. Build only after staging backend health checks pass: npx eas-cli build --platform android --profile railway-staging.
5. Test installed build on a real Android device. Legacy production profile is intentionally unchanged until approval. Never publish preview as a live update.
