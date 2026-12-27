import "server-only";

import { z } from "zod";

export const positiveSafeInteger = z.int().positive();
export const decimalInteger = z.string().regex(/^[1-9][0-9]*$/).transform(Number).pipe(positiveSafeInteger);
