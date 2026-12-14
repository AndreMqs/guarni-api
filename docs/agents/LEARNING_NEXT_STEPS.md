# Guarni ? progresso e pr?ximos passos

Atualizado em 13/12/2026. Guia humano; a IA retoma pelo PROJECT_CONTEXT.md.
Contratos e regras do produto: [MVP_SPEC.md](../MVP_SPEC.md), por assunto.

## Estrat?gia

**Aprender uma vez, automatizar as repeti??es, entregar o MVP mais r?pido.**
Voc? implementa manualmente o primeiro exemplo relevante de cada conceito novo.
Depois de pratic?-lo, entender seu motivo e conseguir explicar seu papel no fluxo,
confirmamos o entendimento e suas repeti??es passam a ser autom?ticas.
C?digo salvo ou teste passando, sozinho, n?o comprova entendimento.

Cada checkpoint separa n?cleo did?tico e aplica??es. A IA explica o problema,
prepara o scaffold, orienta sua implementa??o e revisa com voc?. Ap?s sua confirma??o,
completa automaticamente as repeti??es necess?rias, executa os testes pertinentes
e atualiza contexto e guia. N?o repetiremos exerc?cios s? por aparecerem em outro m?dulo.
Uma combina??o que cria um problema novo exige explica??o e pr?tica desse n?cleo novo.

Controllers, m?dulos, DTOs, Swagger, queries simples, CRUDs, filtros, responses e
testes repetitivos podem ser automatizados. O mesmo vale para autoriza??o,
transa??es, expectedVersion, eventos at?micos e locks equivalentes j? praticados.
N?o aceleraremos removendo funcionalidades, autoriza??o ou garantias transacionais.

**Cad?ncia atual:** a prioridade ? ter um backend MVP funcional cedo para liberar o
trabalho do guarni-ai. Conceitos simples ou j? praticados recebem explica??o curta e
s?o implementados/testados pela IA. Voc? implementa manualmente somente o primeiro
n?cleo novo de alto valor; pode pedir qualquer outro trecho para fazer ? m?o. Acelerar
n?o diminui o escopo, a autoriza??o, a integridade transacional nem a cobertura de testes.

## Estado e conceitos praticados

| Etapa                | Entrega / aprendizado                                                                                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1 ? Setup           | Primeiro User + Unit + OWNER at?micos; token de setup, timingSafeEqual, advisory lock, rollback e concorr?ncia.                                                                                       |
| C2 ? Senhas          | Argon2, JWT, troca com senha atual, credentialVersion, update condicionado e revoga??o; token novo assinado dentro da transa??o.                                                                      |
| C3 ? Unidade         | Guard de membership ativa, UUID validado, decorator e GET settings; isolamento entre unidades.                                                                                                        |
| C4 ? Papel           | Hierarquia solicitante/alvo, lock pessimista da unidade, ?ltimo OWNER, expectedVersion, snapshots e primeiro BusinessEvent at?mico.                                                                   |
| C5 ? Dia operacional | ClockService injet?vel, Luxon, timezone IANA e corte; 02:59 pertence ao dia anterior e 03:00 inicia o novo dia. OperationalDay preserva limites e trata cria??o concorrente pela constraint esperada. |
| Repeti??es entregues | Listagem/detalhe de equipe com filtros, hierarquia, respostas p?blicas e Swagger.                                                                                                                     |

Listagem/detalhe est?o commitados em e740b69; altera??o de papel em d3ba95e;
refatora??o dos fluxos anteriores em 5ac347a. OWNER/MANAGER listam a equipe;
no detalhe, MANAGER s? acessa EMPLOYEE. Cadastro, reativa??o, desativa??o com
reatribui??o e reset pela API de equipe ainda est?o pendentes.

J? existem admin:list-users e owner:reset-password: identificam contas e recuperam
um OWNER ativo sem expor hash; o reset interativo gera senha e revoga tokens.
A troca de senha foi confirmada no Swagger. Settings, altera??o de papel e leituras
de equipe t?m testes automatizados; confirma??o manual ainda n?o registrada.

?ltimos checks da aplica??o em 13/12/2026: **65 unit?rios e 89 E2E**, build,
tipos (src + test) e lint aprovados. E2E usam exclusivamente guarni_test.
Scaffolds/rotas 501 n?o significam entrega pronta.

## C5 conclu?do ? Dia operacional e timezone

**N?cleo praticado:** voc? criou ClockService injet?vel e usou Luxon para interpretar
o instante no timezone IANA da unidade. Confirmou que o timezone configurado evita
depender do fuso do processo Node e aplicou o corte: 02:59 pertence ao dia anterior;
03:00 inicia o novo dia.

**Automatizado:** cria??o/consulta concorrente de OperationalDay, limites hist?ricos,
GET context, permiss?es, DTO/Swagger, valida??o IANA no setup e testes unit?rios/E2E.
C6 conclu?do: PATCH settings automatizado para OWNER/MANAGER, com update condicionado,
conflito de vers?o, BusinessEvent at?mico, rollback, concorr?ncia e preserva??o dos
dias hist?ricos. Pr?ximo: preparar tarefas com padr?es conhecidos e praticar no C8
o primeiro n?cleo novo de execu??o concorrente; C7 j? foi incorporado aos eventos.

Gest?o administrativa de tarefas est? entregue: cria??o, cat?logo mensal, por data,
detalhe, edi??o com expectedVersion, c?pia e timeline. Os eventos TASK_CREATED,
TASK_UPDATED e TASK_COPIED s?o at?micos. A simplifica??o para tarefas di?rias
independentes (sem respons?vel, dueTime/dueAt, tipo de atribui??o ou v?nculo da
c?pia) foi automatizada por usar migration, CRUD e testes j? praticados; n?o
representa um novo n?cleo de aprendizado. Execu??o concorrente segue como C8 e
corre??o depende desse fluxo.

## Demais checkpoints

| Checkpoint                       | N?cleo que voc? implementa para aprender                                                                                                                                                                                               | Aplica??es automatizadas                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| C6 ? Configura??es/versionamento | Conclu?do sem novo n?cleo: expectedVersion, update condicionado e evento at?mico foram reaplicados.                                                                                                                                    | PATCH settings, valida??es, autoriza??o, concorr?ncia, rollback e limites hist?ricos entregues.                          |
| C7 ? Eventos                     | Primeiro BusinessEvent at?mico j? praticado no C4; n?o repetir a aula.                                                                                                                                                                 | Eventos equivalentes nos demais fluxos, snapshots seguros e testes de rollback.                                          |
| C8 ? Execu??o concorrente        | Primeiro fluxo real com lock da tarefa, revalida??o dentro da transa??o, duas execu??es em conflito e rela??o entre vers?o/transa??o/lock. Explicar e praticar o n?cleo novo da disputa execu??o versus fechamento quando introduzida. | Execu??es e corre??es equivalentes ap?s entendimento; manter regras de autoria, fechamento e evid?ncia. |
| C9 ? Scheduler/reconcilia??o     | Primeiro job idempotente com @nestjs/schedule, fechamento atrasado e recupera??o ap?s restart.                                                                                                                                         | Jobs derivados, integra??o da reconcilia??o e repeti??es de testes.                                                      |
| C10 ? Fotos/storage              | Primeiro fluxo completo: multipart, valida??o, processamento de imagem, storage privado, metadata no banco e leitura por URL assinada.                                                                                                 | Substitui??o, reten??o, limpeza de ?rf?s e varia??es; unicidade da evid?ncia depende do n?cleo C11.                      |
| C11 ? ?ndice parcial             | Entender e criar o primeiro UNIQUE parcial para uma ?nica evid?ncia vigente por execu??o.                                                                                                                                              | Aplica??es equivalentes e ?ndices comuns sem novas aulas obrigat?rias.                                                   |
| C12 ? Agrega??es                 | Uma agrega??o real com QueryBuilder/SQL, entendendo como produz a m?trica.                                                                                                                                                             | Dashboard, hist?rico di?rio/mensal e agrega??es semelhantes.                                                             |

A numera??o organiza o aprendizado; depend?ncias do produto orientam a execu??o.
Cada etapa automatiza o que j? sabemos e reserva s? o problema novo para pr?tica.
Cadastro/reativa??o/reset de equipe, tarefas e demais endpoints com padr?es conhecidos
n?o exigem sess?es manuais de CRUD. Respeitar depend?ncias: por exemplo, desativa??o
com reatribui??o exige tarefas operacionais. Nenhum contrato ? descartado para acelerar.

## Marcos de produto

**Marco A ? Backend MVP funcional:** completar equipe, dia operacional, tarefas,
execu??o, fechamento, evid?ncias, corre??es, dashboard, hist?rico e auditoria conforme
MVP_SPEC. Preservar o escopo acordado; exporta??o de auditoria continua fora do MVP.

**Marco B ? Integra??o frontend, s? ap?s A:** substituir mocks por HTTP, integrar
sess?o/unidades/memberships, IDs e vers?es reais, arquivos/evidenceId, erros e validar
os fluxos ponta a ponta. Preservar view ? hook ? api/adaptador ? HTTP; ajustes pontuais
somente nessa fase. **guarni-web permanece congelado agora.**

## Organiza??o e valida??o

Fun??es com responsabilidades claras; l?gica espec?fica privada/local, l?gica
independente reutiliz?vel em utils. M?ximo tr?s par?metros; acima disso, objeto
tipado expl?cito na assinatura e desestrutura??o no corpo. Evitar fragmenta??o trivial.

Durante a escrita: revis?o por leitura/diff. Formata??o, build e checks pertinentes
quando completarmos fluxo para testar/rodar/commit. Atualizar documentos ao concluir
fluxos/checkpoints e antes de commits, sem di?rio nem supor aprendizado n?o confirmado.
Seguran?a, autoriza??o, consist?ncia e testes s?o crit?rios de entrega. Commit e deploy
continuam dependendo de pedido; os marcos n?o autorizam publica??o autom?tica.
