import type { TinaField } from "tinacms";
import type { TinaTemplate } from "@tinacms/cli";

const menuPositie = {
  type: "number",
  name: "menu_positie",
  label: "Positie in menu",
  description: "Laag nummer = vooraan. Leeg = niet in het menu.",
};

// Only matters while a page is not published, see _plugins/hidden_pages.rb
const testsite = {
  type: "boolean",
  name: "preview",
  label: "Tonen op de testsite",
  description:
    'Voor een pagina die nog niet gepubliceerd is. Bekijk de <a href="https://hpr-preview.netlify.app/nl/" target="_blank" rel="noopener" style="text-decoration: underline">testsite</a>, een paar minuten na het opslaan.',
};

export function pagina() {
  return {
    name: 'pagina',
    label: 'Pagina',
    fields: [
      {
        type: "string",
        name: "title",
        label: "Titel",
        required: true,
        isTitle: true,
      },
      {
        type: "boolean",
        name: "published",
        label: "Published / Actief",
      },
      testsite,
      menuPositie,
      {
        type: "rich-text",
        name: "body",
        label: "Content",
        description: "De inhoud van de pagina",
        isBody: true,
      },
    ]
  } as TinaTemplate;
}

export function homepagina() {
  return {
    name: 'homepagina',
    label: 'Homepagina (met aftelklok)',
    defaultItem: {
      layout: "title",
    },
    fields : [
      {
        type: "string",
        name: "title",
        label: "Titel",
        isTitle: true,
        required: true,
      },
      {
        type: "boolean",
        name: "published",
        label: "Published / Actief",
      },
      testsite,
      menuPositie,
      {
        type: "rich-text",
        name: "body",
        label: "Content",
        description: "De inhoud van de pagina",
        isBody: true,
      },
      {
        type: "string",
        name: "layout",
        label: "layout",
        ui: { component: "hidden" },
      },
    ],
  } as TinaTemplate;
}

// _data/translation.yml, used by scripts/translate.py
export function vertalingen() {
  return [
    {
      type: "string",
      name: "algemeen",
      label: "Achtergrond en toon",
      description:
        "Uitleg voor de vertaler (AI). Een wijziging hier vertaalt alle pagina's in alle talen opnieuw.",
      ui: { component: "textarea" },
    },
    ...[["en", "Engels"], ["de", "Duits"], ["fr", "Frans"]].map(([taal, naam]) => ({
      type: "string",
      name: `stijl_${taal}`,
      label: `Extra aanwijzingen ${naam}`,
      description: `Een wijziging hier vertaalt alleen de pagina's in het ${naam} opnieuw.`,
      ui: { component: "textarea" },
    })),
    {
      type: "object",
      name: "termen",
      label: "Woordenlijst",
      description:
        "Vaste vertalingen. Een wijziging vertaalt alle pagina's opnieuw in de talen die je aanpast. Leeg = de vertaler kiest zelf.",
      list: true,
      ui: { itemProps: (term) => ({ label: term?.nl || "Nieuwe term" }) },
      fields: [
        { type: "string", name: "nl", label: "Nederlands", required: true },
        { type: "string", name: "en", label: "Engels" },
        { type: "string", name: "de", label: "Duits" },
        { type: "string", name: "fr", label: "Frans" },
      ],
    },
  ] as TinaField[];
}
