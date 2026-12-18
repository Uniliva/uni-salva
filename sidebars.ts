import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

/**
 * Creating a sidebar enables you to:
 - create an ordered group of docs
 - render a sidebar for each doc of that group
 - provide next/previous navigation

 The sidebars can be generated from the filesystem, or explicitly defined here.

 Create as many sidebars as you want.
 */

const crossLinks = [
  {
    type: 'category' as const,
    label: '🔗 Arquiteturas em outras seções',
    collapsed: true,
    link: {
      type: 'generated-index' as const,
      title: 'Arquiteturas em outras seções',
      description: 'Atalhos para as notas de arquitetura que vivem em Cloud e Mensageria. O conteúdo fica nas páginas originais.',
    },
    items: [
      {
        type: 'category' as const,
        label: '☁️ Boas arquiteturas em cloud',
        collapsed: true,
        items: [
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/index', label: 'Visão geral'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/api-baixa-latencia', label: 'API de baixa latência'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/api-serverless', label: 'API serverless'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/consumo-fila-lambda', label: 'Consumo de fila com Lambda'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/worker-container-fila', label: 'Worker em container com fila'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/jobs-e-batch', label: 'Jobs e batch'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/eventos-e-streaming', label: 'Eventos e streaming'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/web-cdn-cache', label: 'Web, CDN e cache'},
          {type: 'ref' as const, id: 'cloud-notes/boas-arquiteturas/multi-regiao', label: 'Multi-região'},
        ],
      },
      {
        type: 'category' as const,
        label: '📨 Boas arquiteturas com Kafka',
        collapsed: true,
        items: [
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/index', label: 'Visão geral'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/eventos-entre-microsservicos', label: 'Eventos entre microsserviços'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/avro-e-schema-registry', label: 'Avro e Schema Registry'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/evolucao-de-schemas', label: 'Evolução de schemas'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/avro-protobuf-json-schema', label: 'Avro, Protobuf e JSON Schema'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/event-sourcing-cqrs', label: 'Event sourcing e CQRS'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/outbox-e-cdc', label: 'Outbox e CDC'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/kafka-streams', label: 'Kafka Streams'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/pipeline-de-ingestao', label: 'Pipeline de ingestão'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/retry-e-dlq', label: 'Retry e DLQ'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/idempotencia-e-exactly-once', label: 'Idempotência e exactly-once'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/particionamento-e-chaves', label: 'Particionamento e chaves'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/consumer-groups-e-escala', label: 'Consumer groups e escala'},
          {type: 'ref' as const, id: 'developer-notes/mensageria/kafka/arquiteturas/cargas-pesadas-e-baixa-latencia', label: 'Cargas pesadas e baixa latência'},
        ],
      },
      {
        type: 'category' as const,
        label: '🤖 Arquiteturas com IA',
        collapsed: true,
        items: [
          {type: 'ref' as const, id: 'ai-notes/arquiteturas-com-ia/assistente-com-rag', label: 'Assistente com RAG'},
          {type: 'ref' as const, id: 'ai-notes/arquiteturas-com-ia/expondo-seu-produto-com-mcp', label: 'Expondo seu produto com MCP'},
          {type: 'ref' as const, id: 'ai-notes/arquiteturas-com-ia/gateway-de-llm', label: 'Gateway de LLM'},
          {type: 'ref' as const, id: 'ai-notes/arquiteturas-com-ia/multiagentes-e-orquestracao', label: 'Multiagentes e orquestração'},
          {type: 'ref' as const, id: 'ai-notes/arquiteturas-com-ia/pipeline-assincrono-de-ia', label: 'Pipeline assíncrono de IA'},
        ],
      },
    ],
  },
];

const sidebars: SidebarsConfig = {
  // By default, Docusaurus generates a sidebar from the docs folder structure
  developerNotesSidebar: [{type: 'autogenerated', dirName: 'developer-notes'}],
  cloudNotesSidebar: [{type: 'autogenerated', dirName: 'cloud-notes'}],
  devopsNotesSidebar: [{type: 'autogenerated', dirName: 'devops-notes'}],
  aiNotesSidebar: [{type: 'autogenerated', dirName: 'ai-notes'}],
  archNotesSidebar: [{type: 'autogenerated', dirName: 'arch-notes'}, ...crossLinks],

  // But you can create a sidebar manually
  
  // tutorialSidebar: [
  //   'intro',
  //   'hello',
  //   {
  //     type: 'category',
  //     label: 'Tutorial',
  //     items: ['tutorial-basics/create-a-document'],
  //   },
  // ],
   
};

export default sidebars;
