// The keys `t()` accepts: Russian's (`resources.ts`), so a key missing from it fails the type check.

import 'i18next'
import type { ru } from './resources'

declare module 'i18next' {
	interface CustomTypeOptions {
		defaultNS: 'translation'
		resources: { translation: typeof ru }
	}
}
