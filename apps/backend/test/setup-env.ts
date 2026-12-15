// env.ts valida estas variáveis no import; os testes não tocam banco, Redis nem rede.
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.REDIS_URL ??= "redis://localhost:6379";
