// The small Mermaid build ships no types: the calls the drawing makes, as its bundle defines them.
declare module '@mermaid-js/tiny/dist/mermaid.tiny.js' {}

type MermaidConfig = Record<string, unknown>

interface MermaidApi {
  initialize(config: MermaidConfig): void
  render(id: string, text: string): Promise<{ svg: string; diagramType: string }>
  mermaidAPI: { getConfig(): MermaidConfig; getSiteConfig(): MermaidConfig }
}

// eslint-disable-next-line no-var
declare var mermaid: MermaidApi
