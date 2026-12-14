# Contexto rápido — 2026-12-13

## Estado / próxima ação

Guarni: checklist operacional de restaurantes. Repositório guarni-api; guarni-web separado, fora do escopo atual.
FEITO: C1 bootstrap atômico; C2 troca/reset+revogação; C3 autorização por unidade+GET settings; CLIs listar/reset.
C4 VALIDADO: PATCH membership role com hierarquia, lock da unidade, revalidação do solicitante, último OWNER, versão/update condicionado e BusinessEvent atômico. Resposta 200 id/role/version, documentada no Swagger; métodos privados. test/membership-role.e2e-spec.ts: 17 cenários.
C5 VALIDADO: ClockService injetável, Luxon/timezone IANA e corte operacional; OperationalDay com limites históricos, criação idempotente via UNIQUE/23505 e GET context com permissões por papel. Timezone do setup validado.
C6 VALIDADO: PATCH settings para OWNER/MANAGER, sem timezone, com expectedVersion/update condicionado, revalidação da membership, evento UNIT_SETTINGS_UPDATED e rollback atômico. Mudança de closingTime afeta somente novos dias.
TAREFAS — gestão administrativa entregue: criar, catálogo mensal, por data, detalhe, editar (expectedVersion/update condicionado), copiar e timeline. Cada tarefa é independente e diária, com um responsável ativo obrigatório na mesma unidade; não há atribuição pessoal/geral, dueTime/dueAt nem vínculo com a cópia. SimplifyTaskDomain1797000000000 removeu os campos fora do escopo e RestoreTaskAssignee1797000000001 restabeleceu o responsável obrigatório. Eventos TASK_CREATED/TASK_UPDATED/TASK_COPIED continuam atômicos. PRÓXIMO: gestão de equipe (criar, reativar, desativar e resetar senha); depois C8 — execução concorrente versus fechamento, primeiro núcleo novo guiado.
FEITO também: GET memberships (OWNER/MANAGER, filtros search/isActive/role, todos os papéis) e GET membership por id (OWNER todos; MANAGER só EMPLOYEE). DTOs/Swagger; somente identificação pública, sem credenciais. Busca literal trim/lowercase, ordem nome/username/id.
PENDENTE: execução/correção, cadastro/reativação/desativação/reset pela API de equipe, evidências, dashboard e auditoria. Contratos/entities prontos não significam regra implementada. Preservar stubs 501.
VALIDAÇÃO atual: 65 unitários + 89 E2E passando; build/lint e tipos src+test OK em 13/12/2026. A migration de simplificação foi aplicada exclusivamente em guarni_test. E2E exclusivamente em guarni_test. Nenhum commit criado.

## Stack / mapa

Node24/Nest12/TS ESM NodeNext/TypeORM/PG17/Argon2id/JWT/Luxon/Vitest/Supertest. Versões: package.json/lock.
API=/v1; Swagger=/docs; saúde=/v1/health. Controllers=HTTP, services=negócio, DTO=entrada, entity=banco. Imports .js; código inglês, mensagens PT-BR em constants; ValidationPipe+Swagger.
Organização em qualquer arquivo: responsabilidades nomeadas; lógica do domínio privada/local, utils somente para lógica independente reutilizável. Regra geral em AGENTS.md.
Toda assinatura: máximo 3 parâmetros; acima disso, objeto explícito (params: Tipo), desestruturação no corpo. updateRole/persistRoleUpdate usam objetos; AuthService obtém repository pelo DataSource.
Revisão C1–C4: login/me/senha, setup, JWT, usuários e CLIs separados em responsabilidades privadas/locais; testes usam cenários nomeados, sem rest posicional para contornar limite. Contratos/transações preservados; funcionalidades 501 não alteradas. Checks acima reexecutados após refatoração; C4 commit d3ba95e, refatoração posterior ainda sem commit.
Auth: src/auth/; setup: src/setup/; autorização: src/memberships/guards/ e decorators/; settings: src/units/; CLIs: src/admin/; migrations: src/database/.

## Invariantes

- synchronize=false; migrations com literais históricos/constraints nomeadas; registrar entity em database/data-source.ts. Mesmo manager nas transações; rollback real; concorrência exige lock/update condicionado.
- Username único/normalizado; senha somente hash. Setup usa X-Setup-Token/timingSafeEqual/advisory lock; unidade existente→409.
- Login exige vínculo ativo. JWT contém sub/credentialVersion; guard consulta usuário/versão. Troca exige senha atual, atualiza hash+versão condicionados e assina token na transação. Reset também revoga.
- Guards JWT→membership(userId=request.user.sub,unitId=rota,isActive=true); validar UUID antes de query; contexto via @CurrentMembership. Validar mesma unidade e permissão por operação.
- Hierarquia prevista: OWNER administra todos; MANAGER só EMPLOYEE; sempre ≥1 OWNER ativo. Auditoria global da unidade exclusiva de OWNER. Preservar histórico, sem hard-delete público.
- Dia operacional usa ClockService e timezone IANA da unidade. Corte exato inicia o novo dia; antes dele pertence ao anterior. Persistir opensAt/closesAt; UNIQUE(unitId,date) + recarga apenas no 23505 da constraint esperada.
- .env/Joi; nunca expor segredos/hashes. Docker volume persistente; Stop não apaga. Desenvolvimento local; não planejar hospedagem externa antes do produto publicável. Testes só guarni_test; E2E serializados entre suites.

## Comandos

Dev: npm run start:dev
Checks: npm run build / npm run lint / npm test / npm run test:e2e
Format: npx prettier --write <arquivos>
Migrations: npm run migration:show / npm run migration:run (disparam build)
Admin: npm run admin:list-users / npm run owner:reset-password -- <username>
Reset é interativo e imprime senha: não logar. Build Nest exclui tipos dos testes; conferir separadamente no marco relevante. Sem reinstalação automática.

## Aprendizagem local / automa??o

Regra: aprender uma vez, automatizar repeti??es. Em cada checkpoint: identificar n?cleo novo?explicar/preparar scaffold?usu?rio implementa/revisa?confirma entendimento?IA completa repeti??es/testa/atualiza docs. N?o tornar checkpoint inteiro manual.
Aprendido=exemplo real implementado + entende motivo + consegue explicar papel no fluxo; registrar confirma??o, n?o inferir s? por c?digo salvo. Combina??o com problema novo exige novo n?cleo guiado.
Automatiz?veis: Nest/DI/DTO/Swagger/valida??es, TypeORM/queries/CRUD/filtros/responses, migrations comuns, Argon2/JWT/revoga??o, membership/hierarquia, transa??es, locks equivalentes, expectedVersion, BusinessEvent at?mico, Clock/Luxon/IANA/corte operacional e testes repetitivos. C6/C7 s?o aplica??es conhecidas, n?o aulas obrigat?rias.
N?cleos novos: C8 primeira execu??o concorrente (lock tarefa/revalida??o/vers?o, intera??o nova com fechamento); C9 primeiro job idempotente/reconcilia??o/restart; C10 primeiro fluxo multipart?valida??o/processamento?storage privado?metadata?URL assinada; C11 primeiro UNIQUE parcial; C12 primeira agrega??o real. Depois automatizar equivalentes, preservando contratos MVP.
Cad?ncia acordada: prioridade ? obter um backend MVP funcional para liberar o guarni-ai. Explicar e automatizar conceitos simples ou j? praticados; reservar implementa??o manual do usu?rio apenas para o primeiro n?cleo novo de alto valor. Ele pode assumir manualmente qualquer trecho adicional por escolha. Acelerar n?o reduz escopo, autoriza??o, integridade transacional ou testes.

## Detalhes sob demanda

guarni-especificacao-final.md (fornecida em 11/12/2026): fonte de verdade de produto e prioridades; substitui planejamento anterior em conflito. Ainda não está versionada neste repositório. docs/MVP_SPEC.md é referência histórica sob demanda; código atual confirma o estado.
LEARNING_NEXT_STEPS.md=guia humano; não necessário para retomar. AGENTS.override.md=local ignorado; AGENTS.md=versionado. Não implementar outros checkpoints por haver scaffold.
