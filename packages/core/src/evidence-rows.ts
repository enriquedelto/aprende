/** Generated from docs/evidencia.md by scripts/check-evidence.ts. Do not edit by hand. */
export interface EvidenceRow {
  id: string;
  principle: string;
  decision: string;
  sources: { label: string; doi: string | null }[];
  confidence: string;
  where: string;
}

export const EVIDENCE: EvidenceRow[] = [
  {
    "id": "E01",
    "principle": "Recuperación activa (efecto test)",
    "decision": "Toda unidad termina en recuperación; releer, subrayar y resumir no son actividades",
    "sources": [
      {
        "label": "Dunlosky 2013",
        "doi": "10.1177/1529100612453266"
      },
      {
        "label": "Roediger & Karpicke 2006",
        "doi": "10.1111/j.1467-9280.2006.01693.x"
      },
      {
        "label": "Adesope 2017",
        "doi": "10.3102/0034654316689306"
      },
      {
        "label": "Weinstein 2018",
        "doi": "10.1186/s41235-017-0087-y"
      }
    ],
    "confidence": "A",
    "where": "sesión, lecciones"
  },
  {
    "id": "E02",
    "principle": "La recuperación también transfiere, con límites",
    "decision": "Variantes distintas del mismo objetivo; sondas de transferencia aparte",
    "sources": [
      {
        "label": "Pan & Rickard 2018",
        "doi": "10.1037/bul0000151"
      }
    ],
    "confidence": "B",
    "where": "familias de ítems"
  },
  {
    "id": "E03",
    "principle": "Práctica espaciada",
    "decision": "FSRS-7 con retención objetivo; fecha límite opcional",
    "sources": [
      {
        "label": "Cepeda 2006",
        "doi": "10.1037/0033-2909.132.3.354"
      },
      {
        "label": "Cepeda 2008",
        "doi": "10.1111/j.1467-9280.2008.02209.x"
      },
      {
        "label": "Latimier 2020",
        "doi": "10.1007/s10648-020-09572-8"
      }
    ],
    "confidence": "A",
    "where": "`learning/scheduler`"
  },
  {
    "id": "E04",
    "principle": "Reaprendizaje sucesivo",
    "decision": "Recuperar hasta criterio en la sesión antes de programar el siguiente repaso",
    "sources": [
      {
        "label": "Rawson & Dunlosky 2011",
        "doi": "10.1037/a0023956"
      }
    ],
    "confidence": "B",
    "where": "`learning/session`"
  },
  {
    "id": "E05",
    "principle": "Intercalado",
    "decision": "Mezclar conceptos confundibles ya vistos; nunca en la primera exposición",
    "sources": [
      {
        "label": "Brunmair & Richter 2019",
        "doi": "10.1037/bul0000209"
      },
      {
        "label": "Kornell & Bjork 2008",
        "doi": "10.1111/j.1467-9280.2008.02127.x"
      }
    ],
    "confidence": "B",
    "where": "`learning/selector`"
  },
  {
    "id": "E06",
    "principle": "Autoexplicación",
    "decision": "\"¿Por qué?\" tras parte de los aciertos; ítem de explicación libre (Feynman)",
    "sources": [
      {
        "label": "Bisra 2018",
        "doi": "10.1007/s10648-018-9434-x"
      },
      {
        "label": "Dunlosky 2013",
        "doi": null
      }
    ],
    "confidence": "B",
    "where": "sesión, tipo `explain`"
  },
  {
    "id": "E07",
    "principle": "Ejemplos resueltos y desvanecimiento",
    "decision": "Ejemplo → completar → resolver",
    "sources": [
      {
        "label": "Renkl & Atkinson 2003",
        "doi": "10.1207/s15326985ep3801_3"
      },
      {
        "label": "Sweller 2019",
        "doi": "10.1007/s10648-019-09465-5"
      }
    ],
    "confidence": "A",
    "where": "lecciones, tipo `worked`"
  },
  {
    "id": "E08",
    "principle": "Inversión de la pericia",
    "decision": "El andamiaje baja al subir la maestría",
    "sources": [
      {
        "label": "Kalyuga 2003",
        "doi": "10.1207/s15326985ep3801_4"
      }
    ],
    "confidence": "B",
    "where": "`learning/selector`"
  },
  {
    "id": "E09",
    "principle": "Principios multimedia",
    "decision": "Lecciones breves, sin adornos, texto y diagrama coordinados",
    "sources": [
      {
        "label": "Mayer 2008",
        "doi": "10.1037/0003-066x.63.8.760"
      }
    ],
    "confidence": "A",
    "where": "generador de lecciones"
  },
  {
    "id": "E10",
    "principle": "Feedback explicativo",
    "decision": "Feedback con el porqué y el malentendido detectado",
    "sources": [
      {
        "label": "Wisniewski 2020",
        "doi": "10.3389/fpsyg.2019.03087"
      },
      {
        "label": "Shute 2008",
        "doi": "10.3102/0034654307313795"
      }
    ],
    "confidence": "A",
    "where": "correctores, UI"
  },
  {
    "id": "E11",
    "principle": "Hipercorrección y calibración",
    "decision": "Confianza antes de ver la solución; panel de calibración",
    "sources": [
      {
        "label": "Butterfield & Metcalfe 2001",
        "doi": "10.1037/0278-7393.27.6.1491"
      }
    ],
    "confidence": "B",
    "where": "intento, panel"
  },
  {
    "id": "E12",
    "principle": "Dificultades deseables",
    "decision": "Dificultad objetivo ajustable; no optimizar la fluidez durante la práctica",
    "sources": [
      {
        "label": "Bjork & Bjork 2011 (capítulo de libro, sin DOI)",
        "doi": null
      }
    ],
    "confidence": "B",
    "where": "selector, ajustes"
  },
  {
    "id": "E13",
    "principle": "Pre-test",
    "decision": "Diagnóstico inicial y pre-pregunta en cada lección",
    "sources": [
      {
        "label": "Richland 2009",
        "doi": "10.1037/a0016496"
      }
    ],
    "confidence": "B",
    "where": "diagnóstico, lecciones"
  },
  {
    "id": "E14",
    "principle": "Aprendizaje por maestría",
    "decision": "Puertas de maestría sobre prerrequisitos",
    "sources": [
      {
        "label": "Kulik 1990",
        "doi": "10.2307/1170612"
      }
    ],
    "confidence": "B",
    "where": "`learning/mastery`"
  },
  {
    "id": "E15",
    "principle": "Tutoría por pasos",
    "decision": "Tutor que guía paso a paso, no solo corrige el resultado",
    "sources": [
      {
        "label": "VanLehn 2011",
        "doi": "10.1080/00461520.2011.611369"
      },
      {
        "label": "Kulik & Fletcher 2016",
        "doi": "10.3102/0034654315581420"
      },
      {
        "label": "Ma 2014",
        "doi": "10.1037/a0037123"
      }
    ],
    "confidence": "A",
    "where": "tutor"
  },
  {
    "id": "E16",
    "principle": "La IA que da respuestas perjudica; con guía no",
    "decision": "Pistas escalonadas; \"ver solución\" explícito, registrado y sin valor de prueba",
    "sources": [
      {
        "label": "Bastani 2025",
        "doi": "10.1073/pnas.2422633122"
      },
      {
        "label": "Kestin 2025",
        "doi": "10.1038/s41598-025-97652-6"
      }
    ],
    "confidence": "A/B",
    "where": "tutor, intento"
  },
  {
    "id": "E17",
    "principle": "Marco ICAP",
    "decision": "Cada actividad declara su nivel; se priorizan los altos",
    "sources": [
      {
        "label": "Chi & Wylie 2014",
        "doi": "10.1080/00461520.2014.965823"
      }
    ],
    "confidence": "B",
    "where": "registro de actividades"
  },
  {
    "id": "E18",
    "principle": "La transferencia lejana es difícil",
    "decision": "Nivel \"profundo\" solo con sonda de transferencia",
    "sources": [
      {
        "label": "Barnett & Ceci 2002",
        "doi": "10.1037/0033-2909.128.4.612"
      }
    ],
    "confidence": "B",
    "where": "`learning/mastery`"
  },
  {
    "id": "E19",
    "principle": "Fallo productivo",
    "decision": "Modo opcional \"intenta antes de la lección\"",
    "sources": [
      {
        "label": "Sinha & Kapur 2021",
        "doi": "10.3102/00346543211019105"
      }
    ],
    "confidence": "C",
    "where": "experimental"
  },
  {
    "id": "E20",
    "principle": "Intenciones de implementación",
    "decision": "Plan cuándo/dónde y recordatorios",
    "sources": [
      {
        "label": "Gollwitzer & Sheeran 2006",
        "doi": "10.1016/s0065-2601(06)38002-1"
      }
    ],
    "confidence": "B",
    "where": "plan, recordatorios"
  },
  {
    "id": "E21",
    "principle": "Estilos de aprendizaje sin respaldo",
    "decision": "No se personaliza por estilo",
    "sources": [
      {
        "label": "Pashler 2008",
        "doi": "10.1111/j.1539-6053.2009.01038.x"
      }
    ],
    "confidence": "A (en contra)",
    "where": "—"
  },
  {
    "id": "E22",
    "principle": "Mentalidad de crecimiento, efecto débil",
    "decision": "No se construye nada sobre ella",
    "sources": [
      {
        "label": "Sisk 2018",
        "doi": "10.1177/0956797617739704"
      }
    ],
    "confidence": "A (débil)",
    "where": "—"
  },
  {
    "id": "E23",
    "principle": "Trazado bayesiano del conocimiento",
    "decision": "BKT por concepto, con priors declarados",
    "sources": [
      {
        "label": "Corbett & Anderson 1995",
        "doi": "10.1007/bf01099821"
      }
    ],
    "confidence": "A",
    "where": "`learning/bkt`"
  },
  {
    "id": "E24",
    "principle": "Elo en sistemas educativos adaptativos",
    "decision": "Dificultad de ítem y habilidad por materia",
    "sources": [
      {
        "label": "Pelánek 2016",
        "doi": "10.1016/j.compedu.2016.03.017"
      }
    ],
    "confidence": "B",
    "where": "`learning/elo`"
  },
  {
    "id": "E25",
    "principle": "Medición con ítems no vistos",
    "decision": "Banco reservado para exámenes diferidos",
    "sources": [
      {
        "label": "Derivada de E01–E02 y de la práctica psicométrica",
        "doi": null
      },
      {
        "label": "sin cita única",
        "doi": null
      }
    ],
    "confidence": "B",
    "where": "exámenes"
  },
  {
    "id": "E26",
    "principle": "Verificación del contenido generado",
    "decision": "Doble resolución, cuarentena, reportes",
    "sources": [
      {
        "label": "Práctica de ingeniería (terramentor)",
        "doi": null
      },
      {
        "label": "sin estudio",
        "doi": null
      }
    ],
    "confidence": "C",
    "where": "generación"
  }
];
