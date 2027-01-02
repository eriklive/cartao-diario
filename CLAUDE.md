@AGENTS.md

## Claude Code

- Os agentes da squad são subagentes de projeto em `.claude/agents/` (`pm`, `cx`, `tech-lead`, `fullstack`). Chame com a Agent tool usando o nome como `subagent_type`.
- Modelo: os quatro agentes rodam em Sonnet (`model: sonnet` no frontmatter), para baratear a cadeia; só a sessão orquestradora usa o modelo da sessão (Opus). No Actions, use a variável `SQUAD_MODEL`.
- Pedido de produto → siga a seção "Orquestração (sessão interativa)" do AGENTS.md: a primeira ação é chamar o `pm` em modo intake.
- No GitHub Actions, os mesmos arquivos são usados pelo workflow `.github/workflows/squad-agente.yml`.
