import { portalPilot } from './test-handler.js';

export const dynamic = 'force-dynamic';

// This mount deliberately has no route to the live portal handler.
export const GET = portalPilot;
