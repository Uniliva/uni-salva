import React, {useEffect, type ReactNode} from 'react';
import clsx from 'clsx';
import {ThemeClassNames} from '@docusaurus/theme-common';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import Heading from '@theme/Heading';
import MDXContent from '@theme/MDXContent';
import type {Props} from '@theme/DocItem/Content';
import {Download} from 'lucide-react';
import styles from './styles.module.css';

function useSyntheticTitle(): string | null {
  const {metadata, frontMatter, contentTitle} = useDoc();
  const shouldRender =
    !frontMatter.hide_title && typeof contentTitle === 'undefined';
  if (!shouldRender) {
    return null;
  }
  return metadata.title;
}

// Imagens são lazy por padrão: forçar o carregamento antes de imprimir.
function loadAllImages(): Promise<void> {
  const imgs = Array.from(
    document.querySelectorAll<HTMLImageElement>('.markdown img'),
  );
  imgs.forEach((img) => {
    img.loading = 'eager';
  });
  return Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), {once: true});
            img.addEventListener('error', () => resolve(), {once: true});
          }),
    ),
  ).then(() => undefined);
}

// true = uma única página contínua (sem quebras); false = páginas A4.
const CONTINUOUS_PAGE = true;
const PAGE_WIDTH_MM = 210;
const PAGE_PADDING_MM = 12;
const MAX_PAGE_HEIGHT_PX = 19000; // limite do Chrome ~ 200in

const mmToPx = (mm: number) => (mm * 96) / 25.4;

// Mede a altura que o conteúdo terá na largura da página e define uma
// folha única com essa altura. Retorna a função que desfaz tudo.
function applyContinuousPage(): () => void {
  const el = document.querySelector<HTMLElement>('.markdown');
  if (!CONTINUOUS_PAGE || !el) {
    return () => {};
  }
  const contentWidth = mmToPx(PAGE_WIDTH_MM - 2 * PAGE_PADDING_MM);
  const prevWidth = el.style.width;
  document.documentElement.classList.add('print-measure');
  el.style.width = `${contentWidth}px`;
  const height = el.scrollHeight;
  el.style.width = prevWidth;
  document.documentElement.classList.remove('print-measure');

  const pageHeight = Math.ceil(height * 1.06 + mmToPx(2 * PAGE_PADDING_MM) + 40);
  if (pageHeight > MAX_PAGE_HEIGHT_PX) {
    return () => {}; // longo demais: mantém a paginação normal
  }
  const style = document.createElement('style');
  style.id = 'continuous-page-style';
  style.textContent = `@media print {
    @page { size: ${PAGE_WIDTH_MM}mm ${pageHeight}px; margin: 0; }
    html.continuous-page .markdown { padding: ${PAGE_PADDING_MM}mm !important; box-sizing: border-box; }
  }`;
  document.head.appendChild(style);
  document.documentElement.classList.add('continuous-page');
  return () => {
    style.remove();
    document.documentElement.classList.remove('continuous-page');
  };
}

function ExportButton(): ReactNode {
  // Também cobre Ctrl+P: dispara o carregamento ao abrir a impressão.
  useEffect(() => {
    const onBeforePrint = () => {
      void loadAllImages();
    };
    window.addEventListener('beforeprint', onBeforePrint);
    return () => window.removeEventListener('beforeprint', onBeforePrint);
  }, []);

  // O navegador usa document.title como nome padrão do PDF.
  return (
    <button
      type="button"
      className={clsx(styles.exportButton, 'no-print')}
      title="Exportar documentação"
      aria-label="Exportar documentação"
      onClick={async () => {
        await loadAllImages();
        const undo = applyContinuousPage();
        window.addEventListener('afterprint', undo, {once: true});
        window.print();
      }}>
      <Download size={18} aria-hidden="true" />
    </button>
  );
}

export default function DocItemContent({children}: Props): ReactNode {
  const syntheticTitle = useSyntheticTitle();
  return (
    <div className={clsx(ThemeClassNames.docs.docMarkdown, 'markdown')}>
      <ExportButton />
      {syntheticTitle && (
        <header>
          <Heading as="h1">{syntheticTitle}</Heading>
        </header>
      )}
      <MDXContent>{children}</MDXContent>
    </div>
  );
}
