// Лабораторна робота №2, пункт 3: статичний аналіз коду.
// Цей конфіг використовується кроком `npm run lint` у CI-пайплайні.
// Крок блокуючий: будь-яке порушення завалює завдання і, через required
// status checks, блокує злиття Pull Request.
import js from '@eslint/js';
import globals from 'globals';

export default [
  // Ігноруємо те, що не є нашим кодом
  {
    ignores: ['node_modules/**', 'dist/**', 'coverage/**'],
  },

  // Базовий набір правил ESLint
  js.configs.recommended,

  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    linterOptions: {
      // Зайвий eslint-disable — теж привід виправити код
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      // express розпізнає обробник помилок за кількістю аргументів,
      // тому `next` лишається невикористаним навмисно
      'no-unused-vars': [
        'error',
        {
          args: 'after-used',
          argsIgnorePattern: '^(req|res|next)$',
          caughtErrors: 'none',
        },
      ],
      // Порожній catch використовується там, де збій кешу не критичний
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'always'],
      'no-console': 'off',
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
];
