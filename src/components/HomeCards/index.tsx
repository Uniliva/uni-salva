import React from 'react';
import Link from '@docusaurus/Link';
import {Code, Cloud, Server, Sparkles, Landmark, ArrowRight} from 'lucide-react';
import styles from './styles.module.css';

const cards = [
  {
    to: '/docs/developer-notes',
    title: 'Developer Notes',
    desc: 'Linux, Java, mensageria, bancos de dados, containers e Git.',
    Icon: Code,
  },
  {
    to: '/docs/cloud-notes',
    title: 'Cloud Notes',
    desc: 'AWS, computação em nuvem e boas arquiteturas distribuídas.',
    Icon: Cloud,
  },
  {
    to: '/docs/devops-notes',
    title: 'DevOps Notes',
    desc: 'Kubernetes, Istio, ArgoCD, Prometheus e Grafana.',
    Icon: Server,
  },
  {
    to: '/docs/ai-notes',
    title: 'AI Notes',
    desc: 'LLMs, contexto e prompts, RAG, MCP, agentes e Skills.',
    Icon: Sparkles,
  },
  {
    to: '/docs/arch-notes',
    title: 'Arch Notes',
    desc: 'SOLID, clean code, hexagonal, system design e multi-tenant.',
    Icon: Landmark,
  },
];

export default function HomeCards(): React.JSX.Element {
  return (
    <div className={styles.grid}>
      {cards.map(({to, title, desc, Icon}) => (
        <Link key={to} to={to} className={styles.card}>
          <span className={styles.icon}>
            <Icon size={20} strokeWidth={1.75} />
          </span>
          <span className={styles.title}>{title}</span>
          <span className={styles.desc}>{desc}</span>
          <span className={styles.cta}>
            Acessar <ArrowRight size={14} strokeWidth={2} />
          </span>
        </Link>
      ))}
    </div>
  );
}
