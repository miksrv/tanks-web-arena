// @ts-check
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig(
	{ ignores: ['dist', 'server/dist', 'node_modules', 'api'] },
	// [no-air] begin
	// The aircraft are parked (docs/mechanics/aircraft.md): their own files are not linted until they are back
	{
		ignores: [
			'game/air',
			'game/ai/airGunner.ts',
			'game/ai/pilot.ts',
			'game/config/air.ts',
			'game/config/vehicles/air',
			'game/tank/model/plane.ts',
			'client/src/fx/planeEngines.ts',
			'client/src/hud/planeSight.ts',
		],
	},
	// [no-air] end
	js.configs.recommended,
	tseslint.configs.recommendedTypeChecked,
	tseslint.configs.stylisticTypeChecked,
	{
		files: ['game/**/*.ts', 'client/**/*.ts', 'server/**/*.ts'],
		languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
		rules: {
			eqeqeq: ['error', 'always'],
			curly: ['error', 'multi-line'],
			'no-console': ['warn', { allow: ['warn', 'error'] }],
			'prefer-const': 'error',
			'no-var': 'error',
			'object-shorthand': 'error',
			'one-var': ['error', 'never'],
			'@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
			'@typescript-eslint/no-non-null-assertion': 'warn',
			'@typescript-eslint/prefer-nullish-coalescing': 'error',
			// Size guards: keep modules and functions small enough to read in one sitting
			'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],
			'max-lines-per-function': ['warn', { max: 120, skipBlankLines: true, skipComments: true }],
			complexity: ['warn', 25],
		},
	},
	{
		// The simulation shared by the browser and the ranked server: it knows neither of them
		files: ['game/**/*.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{ patterns: ['**/client/**', '**/server/**', '@game/*', 'node:*', 'ws'] },
			],
		},
	},
	{
		files: ['client/src/**/*.ts'],
		languageOptions: { globals: globals.browser },
		rules: { 'no-restricted-imports': ['error', { patterns: ['**/server/**', '**/game/**', 'node:*'] }] },
	},
	{
		// The ranked server: the game's own simulation under Node
		files: ['server/**/*.ts', 'client/vite.config.ts'],
		languageOptions: { globals: globals.node },
		rules: {
			'no-console': 'off',
			'no-restricted-imports': ['error', { patterns: ['**/client/**', '**/game/**'] }],
		},
	},
	{
		// Data tables: long by nature
		files: ['game/config/vehicles/**/*.ts'],
		rules: { 'max-lines': 'off' },
	},
	{
		files: ['*.js', '*.ts'],
		...tseslint.configs.disableTypeChecked,
		languageOptions: { globals: globals.node },
	},
	{
		// Tooling scripts: Node, with functions that run inside the page
		files: ['scripts/**/*.mjs'],
		...tseslint.configs.disableTypeChecked,
		languageOptions: { globals: { ...globals.node, ...globals.browser } },
	},
	prettier,
)
