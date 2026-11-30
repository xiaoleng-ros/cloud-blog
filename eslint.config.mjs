import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import prettierRecommended from 'eslint-plugin-prettier/recommended'

/**
 * 仓库级 ESLint 配置。
 *
 * 分层：
 *   1. @eslint/js recommended              —— JS 基础正确性（未定义变量、不可达代码等）
 *   2. typescript-eslint recommended      —— TS 专项（未使用变量、any 滥用）
 *   3. eslint-plugin-prettier/recommended —— 关掉所有与 Prettier 冲突的格式规则，
 *      并把 Prettier 差异报成 lint 错误（CI 里 fmt:check 与 lint 二选一即可）
 *   4. 两条需要类型信息的规则（no-floating-promises / no-misused-promises）
 *      通过 projectService 让每个文件自动找到所属 tsconfig（blog 与 cms 各一份）。
 *
 * 渐进策略：以 recommended 为基线，新代码必须零告警；历史告警按目录逐批清零，
 * 避免一次性制造上千条噪音把 CI 淹没。
 */
export default tseslint.config(
  // ---- 全局忽略：产物、第三方、生成代码 ----
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/.astro/**',
      '**/dist/**',
      '**/build/**',
      'apps/cms/public/**',
      'apps/blog/public/**',
      'apps/cms/src/payload-types.ts',
      'apps/cms/src/payload-generated-schema.ts',
      'apps/cms/src/migrations/**',
      // Payload 自动生成的 importMap（每次 dev/build 重写，双引号风格与仓库相反）
      'apps/cms/src/app/(payload)/admin/importMap.js',
      'apps/cms/**/importMap.js',
      // Next 自动生成（.gitignore 已忽略），不参与 lint
      'apps/cms/next-env.d.ts',
      '**/patches/**',
      '**/*.lock',
      '**/package-lock.json',
    ],
  },

  // ---- 基线 ----
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettierRecommended,

  {
    files: ['**/*.{js,mjs,cjs,ts,tsx,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // 控制字符正则用于 XML/RSS 的非法字符清理，是刻意写法
      'no-control-regex': 'off',
      // 格式归 Prettier，这里只管正确性
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
      // 仓库里大量「拿不到就回退默认值」的写法，空 catch 是刻意为之
      'no-empty': ['error', { allowEmptyCatch: true }],
      // 脚本类代码（scripts/、astro.config、next.config）用 process.exit 退出
      'no-process-exit': 'off',
      // TS 编译器自己管未定义变量，避免重复报
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      // any 要写明理由；历史代码里有 2 处刻意使用（见 comment-markdown.ts / blog-sync.ts 注释）
      // 历史代码里有若干处刻意 any（comment-markdown 的 hast 树、payload-api 的站点设置），
      // 均有注释说明理由；类型安全由 astro check / tsc 与运行时校验共同兜底。
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },

  // ---- 需要类型信息的规则（只对 ts/tsx 开） ----
  // projectService 自动为每个文件找所属 tsconfig；不在任何 tsconfig include 里的文件
  // （scripts/、tests/、根配置）走 allowDefaultProject，否则 ESLint 会在这些文件上直接崩掉。
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['tests/*.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // 悬空 promise 必须显式 void（仓库 loader 轮询已遵循此约定）
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
    },
  },
)
