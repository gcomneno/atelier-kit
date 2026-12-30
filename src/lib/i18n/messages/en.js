/** Operator-facing message catalog (English). */
export default {
  studio: {
    layout: {
      eyebrow: 'Atelier-Kit studio',
      title: 'Local authoring',
      hostedTitle: 'Hosted authoring',
      demoTitle: 'Demo Studio',
      nav: {
        dashboard: 'Overview',
        siteGroup: 'Showcase settings',
        contentGroup: 'Editorial',
        publishGroup: 'Go live',
        site: 'Site',
        identity: 'Identity',
        appearance: 'Visitor appearance',
        hero: 'Hero',
        contact: 'Contact',
        social: 'Social',
        layout: 'Layout',
        footer: 'Footer',
        analytics: 'Analytics',
        about: 'About',
        catalog: 'Catalog',
        items: 'Items',
        news: 'News',
        collections: 'Collections',
        signals: 'Signals',
        readiness: 'Readiness',
        help: 'Help',
        preview: 'Preview',
        systemGroup: 'System',
        system: 'Configure Studio',
        language: 'Language',
        shutdown: 'Stop studio'
      }
    },
    demo: {
      intro:
        'Try the limited public Studio safely. This temporary sandbox only lets you edit the social links used by the Demo showcase.',
      socialIntro:
        'Change Instagram, Facebook, X or GitHub links in the isolated Demo sandbox, then save to inspect the Visitor-facing result.',
      expiryNote:
        'Your guest Studio session is temporary. The sandbox may be reset independently of your browser session.',
      savedNote:
        'Saved to the Demo sandbox. The public deployment may need a short moment before the new links are visible.',
      viewUpdatedSite: 'View the public Demo'
    },
    hosted: {
      intro:
        'Edit the admitted Hosted content here. A successful save commits to the configured GitHub authoring branch; deployment and the Visitor Preview are separate.',
      authoringState: {
        title: 'Hosted authoring state',
        revision: 'Authored revision: {revision}',
        deploymentManual:
          'Saved changes are committed to GitHub. Deployment is manual in this phase and is not tracked by Hosted Studio; Preview may still show an older immutable deployment snapshot.'
      }
    },
    dashboard: {
      pageTitle: 'Studio · Overview',
      intro:
        'Four areas, matching the left menu: pick where to work. Each box opens the first page in that group.',
      zonesLegend: 'Studio areas',
      hostedIntro:
        'This private Hosted Studio exposes bounded Social and Hero authoring. Saves commit to GitHub; the public Preview is a separately deployed snapshot and may lag behind the authored revision.',
      hostedZonesLegend: 'Hosted authoring areas',
      zones: {
        site: {
          eyebrow: 'Showcase',
          title: 'Showcase settings',
          description: 'How the public site looks: identity, colors, layout and contact points.'
        },
        content: {
          eyebrow: 'Editorial',
          title: 'Pages and works',
          description: 'Copy, catalog, items, collections, news and visitor signals.'
        },
        publish: {
          eyebrow: 'Online',
          title: 'Go live',
          description: 'Site preview and pre-launch checks.'
        },
        system: {
          eyebrow: 'System',
          title: 'Configure Studio',
          description: 'Language, operator guide and closing Studio.'
        },
        social: {
          eyebrow: 'Hosted',
          title: 'Social authoring',
          description: 'Manage the social links shown on the public site.'
        },
        hero: {
          eyebrow: 'Hosted',
          title: 'Hero authoring',
          description: 'Manage the admitted Hero banner, image and metadata.'
        },
        preview: {
          eyebrow: 'Deployment',
          title: 'Deployed Preview',
          description: 'Open the currently deployed Visitor snapshot. It may not yet contain the latest authored revision.'
        }
      }
    },
    analytics: {
      pageTitle: 'Studio · Analytics',
      intro:
        'Configure optional traffic measurement for the public Visitor site.',
      title: 'Vercel Web Analytics',
      description:
        'When enabled, Atelier-Kit initializes Vercel Web Analytics only on public Visitor routes. Studio routes are excluded.',
      enabled: 'Enable Vercel Web Analytics',
      dashboardRequired:
        'Web Analytics must also be enabled in the Vercel project dashboard.',
      publishRequired:
        'Data collection starts only after publishing a deployment that contains this integration.',
      noHistory:
        'Traffic from before activation cannot be reconstructed.',
      pageViewsOnly:
        'The baseline integration measures traffic and page views; custom interaction funnels are not included.',
      save: 'Save Analytics settings'
    },
    system: {
      pageTitle: 'Studio · System',
      intro: 'Choose the interface language, or stop Studio when you are done editing.',
      language: {
        pageTitle: 'Studio · Language',
        intro: 'Language applies to Studio labels and the visitor-facing site UI. Content you write in YAML is not translated automatically.',
        title: 'Interface language',
        description: 'Choose the language for menus, buttons and system messages.',
        field: 'Language',
        languages: {
          it: 'Italian',
          en: 'English'
        },
        save: 'Save language'
      },
      shutdown: {
        pageTitle: 'Studio · Stop studio',
        intro: 'Stop the local dev server when you are done editing. Your saved files stay on disk.',
        title: 'Stop studio',
        description: 'Closes the local authoring server started with npm run studio or studio:launch.',
        hint: 'You can also press Ctrl+C in the terminal where the server is running.',
        action: 'Stop studio server',
        confirm: 'Stop the Studio server? Saved changes stay on disk, but you will need to restart Studio to keep editing.',
        stopping: 'Stopping studio…',
        success: 'Studio stopped',
        stopped: 'Studio stopped',
        fallback: 'Studio stopped. You can close this tab.',
        unavailable: 'Studio shutdown is only available in local authoring mode.'
      }
    },
    forms: {
      legend: '<span class="legend-required">*</span> Required field · <span class="legend-optional">(optional)</span> Optional field',
      required: 'Required field',
      optional: '(optional)',
      requiredWhenEnabled: 'Required when enabled',
      atLeastOne: 'Choose at least one'
    },
    editorial: {
      toolbar: 'Text emphasis',
      inlineFont: 'Inline font',
      preview: 'Preview',
      tags: {
        accent: 'Accent',
        intro: 'Intro',
        heading: 'Heading',
        muted: 'Muted',
        white: 'White',
        black: 'Black',
        larger: 'Increase text size',
        smaller: 'Decrease text size',
        strong: 'Strong',
        em: 'Emphasis'
      },
      remove: 'Remove formatting',
      feedback: {
        selectionRequired: 'Select some text to enable formatting commands.',
        empty: 'Select some text before applying a command.',
        applied: 'Formatting applied.',
        replaced: 'Existing formatting replaced.',
        removed: 'Formatting removed.',
        plain: 'The selection has no Atelier Mark formatting.',
        'already-applied': 'That formatting is already applied.',
        'invalid-markup': 'Fix the invalid Atelier Mark before changing formatting.',
        'crosses-markup': 'Select the complete formatted text or only its inner text.',
        'invalid-command': 'That formatting command is not supported.'
      }
    },
    imageMutation: {
      add: 'A new image will be added when you save.',
      replace: 'The current image will be replaced when you save.',
      remove: 'The current image will be removed when you save.'
    },
    accessGuide: {
      title: 'Recommended access',
      intro: 'How to use the studio safely and publish changes online.',
      localOnly:
        'Start with npm run studio:launch from the site folder. Do not expose the dev server on your network.',
      productionReadonly:
        '/studio is disabled on the live Vercel site. Never set ATELIER_STUDIO=1 in production.',
      previewFirst:
        'Open Preview in another tab to check visitor-facing pages after each save.',
      publishWhenReady:
        'Open Publish readiness in the studio and click Put site online when your content is ready.',
      keepBackups:
        'Commit to Git (or copy the folder) before large edits. Photos live in static/images/items/.',
      desktopClient:
        'For non-technical clients, ship Atelier Desktop (see desktop/README.md). It starts localhost studio without a terminal.'
    },
    help: {
      pageTitle: 'Studio · Help',
      intro:
        'Operator guide for Atelier-Kit Studio: where each setting lives, how saves work and what to check before going live.',
      tocTitle: 'On this page',
      toc: {
        workflow: 'Workflow',
        site: 'Showcase and site settings',
        atelierMark: 'Atelier Mark',
        content: 'Editorial content',
        itemPage: 'Item detail page',
        publish: 'Preview and publishing',
        upgrade: 'Client site upgrades',
        limits: 'YAML-only options',
        safety: 'Safety and access'
      },
      workflow: {
        title: 'Recommended workflow',
        intro: 'Typical path from editing to checking the public site.',
        steps: {
          1: 'Pick an area from the left menu (or Overview). Each page saves YAML files in the project.',
          2: 'Fill in fields and press Save. Fields marked * are required; (optional) can stay empty.',
          3: 'Open Preview in another tab and reload after important saves.',
          4: 'For ordered lists (items, collections, news) use ↑↓ arrows and Save ordering.',
          5: 'Before launch, open Readiness: Content Doctor, validation and publish prep.'
        }
      },
      site: {
        title: 'Showcase and site settings',
        intro: 'Public site identity, appearance and structure. Changes show on home, catalog and sidebar.'
      },
      pages: {
        identity:
          'Site name, tagline (with optional Atelier Mark emphasis), intro title, home intro, visitor language, URL and social preview image.',
        appearance: 'Color presets, five editable colors, Google font and optional background.',
        hero: 'Home banner: image, copy and visibility.',
        layout: 'Layout preset, home/sidebar/menu blocks and widget order.',
        contact: 'Email and WhatsApp for the visitor brief on item pages.',
        social: 'Instagram, Facebook, X and GitHub links in the header and footer.',
        footer: 'Link columns, copyright and legal line.'
      },
      atelierMark: {
        title: 'Atelier Mark — inline text emphasis',
        intro:
          'Atelier Mark applies controlled semantic emphasis, color, size or font presets in supported site texts — no HTML, custom CSS or font URLs. Plain text without { stays unchanged.',
        whereTitle: 'Where it works',
        where: {
          1: 'Studio → Site → Identity → Tagline.',
          2: 'Studio → Site → Identity → Intro title (home hero heading).',
          3: 'Studio → Site → Identity → Home intro text (per paragraph).',
          4: 'Studio → Site → Identity → Multiline signature (validated per paragraph).'
        },
        syntaxTitle: 'Syntax',
        syntax: {
          1: '{accent}…{/accent} — accent color',
          2: '{intro}…{/intro} — intro title color',
          3: '{heading}…{/heading} — heading color',
          4: '{muted}…{/muted} — muted text',
          5: '{white}…{/white} / {black}…{/black} — explicit colors; check contrast against the background.',
          6: '{larger}…{/larger} / {smaller}…{/smaller} — one controlled size level.',
          7: '{strong}…{/strong} / {em}…{/em} — semantic strong or italic emphasis.',
          8: '{font:fraunces}…{/font} — supported font preset. Literal braces: {{ and }}. Tags cannot nest. Unknown or unclosed tags block Save.'
        },
        studioTitle: 'In Studio',
        studio: {
          1: 'Open Site → Identity and use the toolbar above tagline, intro title, home intro or signature.',
          2: 'Select text and choose a color, size or supported inline font preset. Empty selections change nothing.',
          3: 'Use Remove formatting to strip supported tokens without deleting text, then check the live preview.'
        },
        validationNote:
          'Invalid markup blocks Save. Run npm run content:doctor before publish. Full reference: docs/usage/editorial-markup.md in the kit repo.'
      },
      content: {
        title: 'Editorial content',
        intro: 'Copy and catalog: each entry maps to a file under content/ or config/.',
        orderNote:
          'Manual order in Items / Collections / News writes sort_order into YAML and applies on home, sidebar and public lists.'
      },
      contentPages: {
        about: '/about page: title, intro, sections and optional portrait.',
        catalog: 'Item singular/plural labels, catalog intro, sort mode and home card limit.',
        items: 'Item list: edit records, reorder cards, create and delete.',
        collections: 'Curated item groups, site order and item order on the collection page.',
        news: '/news posts: create, edit, reorder and delete.',
        signals: 'Global Signal Clouds: single-choice questions on item pages and in the visitor brief.'
      },
      itemPage: {
        title: 'Item record — public detail page',
        intro:
          'The /items/{id} page combines item content and shared settings. Not everything is configured on the same Studio screen.',
        inStudioTitle: 'On Studio → Items → {id}',
        inStudio: {
          1: 'Title, subtitle, status, description and notice.',
          2: 'Image: upload JPG/PNG/WebP or path under static/images/items/.',
          3: 'Item details: editable, reorderable rows; use Group › Label (or >) to render a highlighted group on the public site.',
          4: 'Delete item removes the YAML file and any uploaded photo.'
        },
        elsewhereTitle: 'Elsewhere in Studio',
        elsewhere: {
          1: 'Signal Clouds → questions/answers below the item page (shared across all items).',
          2: 'Site → Contact → email/WhatsApp and visitor brief button labels.',
          3: 'Site → Appearance → page colors and font.',
          4: 'Catalog + item order → previous/next navigation and card position.',
          5: 'Collections → which groups include this item.'
        },
        previewNote: 'Use Preview item at the top of the Studio item page to open /items/{id} in a new tab.'
      },
      publish: {
        title: 'Preview and publishing',
        intro: 'Check the visitor site and readiness before going live.',
        preview: 'local public site (reload after saves).',
        readiness: 'Content Doctor, publish prep and Vercel deploy when the repo is ready.'
      },
      upgrade: {
        title: 'Client site upgrades',
        intro:
          'A new kit release does not update live client sites automatically. Each client project must be synced and redeployed manually.',
        steps: {
          1: 'Ship the kit: merge to main, git tag vX.Y.Z and publish a GitHub release.',
          2: 'In the client folder: npm run site:upgrade -- --from ../atelier-kit --dry-run to preview the plan.',
          3: 'Apply with npm run site:upgrade -- --from ../atelier-kit (or add --yes).',
          4: 'config/, content/ and static/images/items/ are never overwritten. List customized src/ paths in .atelier-kit-preserve.',
          5: 'Then npm install (if dependencies changed), npm run check, npm run build and publish or push to Vercel.'
        },
        note: 'The deployable applied version is recorded in .atelier-kit-version. See docs/usage/client-scaffold.md for details.'
      },
      commands: {
        title: 'Terminal commands',
        intro: 'Useful outside Studio or in CI. Run from the project folder.',
        validate: {
          cmd: 'npm run content:validate',
          desc: 'Checks YAML structure, ids, missing images and cross-references.'
        },
        doctor: {
          cmd: 'npm run content:doctor -- --strict',
          desc: 'Editorial reminders; with --strict fails when notes need fixing.'
        },
        publish: {
          cmd: 'npm run publish -- --deploy',
          desc: 'Validation, check, build and deploy to Vercel (when configured).'
        },
        upgrade: {
          cmd: 'npm run site:upgrade -- --from ../atelier-kit',
          desc: 'Sync src/ and scripts/ from a newer kit without touching config or content.'
        }
      },
      limits: {
        title: 'YAML-only options',
        intro: 'Some advanced options do not have a Studio field yet.',
        items: {
          1: 'Item details beyond one grouping level (Group › Label): content/items/{id}.yaml.',
          2: 'External preview link on an item (preview field with href and label).',
          3: 'Full legal copy: config/legal.yaml.'
        }
      }
    },
    site: {
      pageTitle: 'Studio · Site settings',
      intro:
        'Edit the public site identity, appearance and contact actions here. Changes are saved directly to the project files. After saving, refresh the preview tab if the homepage does not update immediately.',
      appearance: {
        title: 'Site appearance',
        intro: 'Colors, typography and optional background image for the public showcase.',
        preset: 'Color preset',
        fontPreset: 'Site font',
        fontPresetHint: 'Loaded from Google Fonts on the public site. “System” uses the device sans-serif with no external requests.',
        fontPreviewTitle: 'Sample heading',
        fontPreviewBody: 'Preview text for catalog cards and paragraphs.',
        baseColor: 'Base background',
        baseColorHint: 'Page background, gradient glow and areas behind header and footer on the public site.',
        accentColor: 'Accent glow',
        accentColorHint: 'Links, buttons, glows and decorative tints in header, cards and sidebar.',
        textColor: 'Text color',
        textColorHint: 'Paragraphs, captions and body copy across the public site.',
        headingColor: 'Heading color',
        headingColorHint: 'Section headings, catalog cards and other secondary titles on the public site.',
        headerTitleColor: 'Header title color',
        headerTitleColorHint: 'Site name or logo text in the top navigation bar.',
        introTitleColor: 'Intro title color',
        introTitleColorHint: 'Main home page heading below the header.',
        cardColor: 'Card color',
        cardColorHint: 'Catalog cards, collections, and raised panels on the public site.',
        preview: 'Background',
        previewHeading: 'Heading',
        previewCard: 'Card',
        backgroundImage: 'Background image',
        backgroundHint: 'JPG, PNG or WebP. Saved under static/images/site/background.*',
        backgroundVsBanner:
          'Use this for a full-page background or a top strip below the header. Custom home layouts may rely on this asset instead of the hero banner.',
        currentBackground: 'Current: {path}',
        removeBackground: 'Remove background image',
        signalOptionStyle: 'Signal answer style',
        signalOptionStyleStandard: 'Standard',
        signalOptionStyleCloud: 'Clouds',
        backgroundFit: 'Background layout',
        backgroundFitTop: 'Top (cover)',
        backgroundFitCenter: 'Center (cover)',
        backgroundFitContain: 'Fit (contain)',
        backgroundFitHint: 'How the background image fills the page behind the content.',
        save: 'Save appearance'
      },
      identity: {
        title: 'Site identity',
        intro: 'Header title, home heading, tagline and home-page messages for visitors.',
        headerTitle: 'Header title',
        headerTitleHint: 'Shown in the top navigation bar. Leave empty to hide text when a logo is set.',
        introTitle: 'Intro title',
        introTitleHint: 'Main heading on the home page below the header.',
        headerLogo: 'Header logo (optional)',
        headerLogoHint: 'JPG, PNG or WebP. Saved under static/images/site/header-logo.*',
        headerLogoAlt: 'Logo description',
        currentHeaderLogo: 'Current: {path}',
        removeHeaderLogo: 'Remove header logo',
        favicon: 'Favicon / browser tab icon',
        faviconHint: 'JPG, PNG or WebP. Saved under static/images/site/favicon.*. Leave empty to use the default Atelier-Kit icon.',
        currentFavicon: 'Current favicon: {path}',
        removeFavicon: 'Remove custom favicon',
        tagline: 'Tagline',
        taglineHint: 'Short line under the intro title on the home page. Leave empty to hide.',
        heroIntro: 'Home intro text',
        heroIntroHint:
          'One line break starts a new line; a blank line starts a new paragraph. Edit text only — theme styling and layout stay the same.',
        heroSignature: 'Signature',
        heroSignatureHint:
          'Personal sign-off on the home page, shown below the intro and right-aligned. Leave empty to hide.',
        footerNote: 'Footer note',
        footerNoteHint: 'Short client text on the home page when no multi-column footer is configured. The Atelier-Kit credit is added automatically and cannot be removed.',
        save: 'Save settings'
      },
      heroBanner: {
        title: 'Banner (optional)',
        intro: 'Visual band below the intro text on the kit default homepage. Turn it off to hide without losing the uploaded image.',
        show: 'Show hero banner on home',
        backgroundImageActive:
          'You already have a background image under Appearance. Some custom home layouts use only that and ignore the hero banner.',
        upload: 'Upload banner image',
        uploadHint: 'JPEG, PNG or WebP. Landscape ratio works best (~3:1).',
        removeHeroImage: 'Remove hero image',
        bannerDescription: 'Description',
        bannerDescriptionHint:
          'Text overlaid on the banner, centered and large. Leave empty to hide.',
        caption: 'Caption (optional)',
        captionHint: 'Text along the bottom of the banner image, centered.',
        href: 'Link (optional, e.g. /news/preview)',
        hrefHint: 'Internal path: makes the image clickable (e.g. /news, /collections).',
        focalPoint: 'Hero banner focal point',
        resetFocalPoint: 'Reset focal point to center',
        save: 'Save hero banner',
        saving: 'Saving…'
      },
      contact: {
        title: 'Contact actions',
        intro: 'Visitor Brief email and optional WhatsApp contact.',
        emailLegend: 'Email',
        emailEnabled: 'Enable email contact',
        emailAddress: 'Contact email',
        emailLabel: 'Email button label',
        emailSubjectPrefix: 'Email subject prefix',
        whatsappLegend: 'WhatsApp',
        whatsappEnabled: 'Enable WhatsApp contact',
        whatsappPhone: 'WhatsApp phone number',
        whatsappLabel: 'WhatsApp button label',
        save: 'Save contact settings'
      },
      social: {
        title: 'Social links',
        intro: 'Optional profile links shown in the site header. Leave a field empty to hide that icon.',
        instagram: 'Instagram URL',
        facebook: 'Facebook URL',
        x: 'X (Twitter) URL',
        github: 'GitHub URL',
        githubHint: 'Any valid GitHub http or https URL, including a GitHub Sponsors page.',
        save: 'Save social links'
      },
      footer: {
        title: 'Legal footer',
        intro:
          'Multi-column footer with copyright and legal line. Shown site-wide when at least one column, copyright or legal line is set. Edit legal page text in config/legal.yaml.',
        copyright: 'Copyright line',
        legalLine: 'Legal line (e.g. P.IVA)',
        showSocial: 'Show social icons in footer',
        showSocialHint: 'Icons appear only after you configure at least one URL under Studio → Social.',
        showSocialNoLinks:
          'Settings saved. “Show social icons” is on, but there are no Social URLs yet — icons stay hidden until you add at least one.',
        columnLegend: 'Column {number}',
        columnTitle: 'Column title',
        columnTitleHint: 'Leave empty to skip this column.',
        linkLabel: 'Link {number} label',
        linkHref: 'Link URL or path',
        save: 'Save footer'
      },
      layout: {
        title: 'Layout',
        intro:
          'Choose one or more places where about, news, collections and catalog appear.',
        blocksLegend: 'Home elements',
        blocksHint:
          'Each active element needs at least one destination. A sidebar destination enables the two-column layout.',
        placements: 'Destinations',
        placementMain: 'Main column',
        placementSidebar: 'Sidebar',
        placementMenu: 'Menu',
        blockName: 'Element name',
        blockNameHint: 'Leave empty to use the default name.',
        latestNewsCount: 'News count',
        save: 'Save layout'
      },
      nextSteps: {
        title: 'Before publishing',
        intro: 'Review publish readiness in the studio and put the site online with one button.',
        link: 'Open publish readiness'
      }
    },
    readiness: {
      pageTitle: 'Studio · Publish readiness',
      intro:
        'Review Content Doctor notes, try the site with Build test first, then put it online when you are ready. Feedback stays in plain language — no terminal commands.',
      doctorTitle: 'Content Doctor',
      doctorOk: 'Nothing obvious to review.',
      doctorReview: 'Review the notes below before publishing.',
      publishTitle: '1. Build test (recommended)',
      publishIntro:
        'Checks that the site can be built correctly without publishing it. This step is optional but recommended before going online.',
      publishRun: 'Test build',
      publishRunning: 'Testing build…',
      publishOk: 'Build test passed. You can put the site online when ready.',
      publishFailed: 'Build test failed. Read the details below and fix the issues before publishing.',
      liveTitle: '2. Put site online',
      liveIntro:
        'Performs the real publication: checks your content, saves your changes, and updates the website visitors can see.',
      liveBlocked: 'Publishing is not set up on this computer yet.',
      livePendingSummary: '{count} update(s) ready to publish.',
      livePendingDetails: 'Show changed files',
      livePendingEmpty: 'No new local changes. You can still refresh the live site from the latest saved version.',
      liveCommitsAhead: '{count} saved update(s) waiting to go online.',
      liveRun: 'Put site online',
      liveRunning: 'Updating live site…',
      liveOk: 'Live site updated successfully.',
      liveOkUrl: 'Live site updated: {url}',
      liveFailed: 'Could not update the live site.',
      liveFailedPreflight:
        'Vercel is not ready: no changes were saved or sent. Ask your operator to link the project and verify Vercel access.',
      liveFailedPrep:
        'Content checks or build failed. Nothing was sent online. Read the details below and fix the issues first.',
      liveFailedCommit:
        'Could not save your changes locally. Ask your operator to check Git setup on this computer.',
      liveFailedPush:
        'Could not send changes to the online repository. Ask your operator to check Git access.',
      liveFailedDeployAfterPush:
        'Content was published to GitHub, but the site was NOT put online. Ask your operator to check Vercel.',
      liveConfirm: 'Put {count} update(s) online now? This checks your content and updates the live site.',
      liveConfirmRedeploy: 'Refresh the live site from your latest saved version?',
      liveCommitMessage: 'Studio update',
      livePhasePreflight: '→ Checking Vercel link and access',
      livePreflightOk: 'Vercel is ready for a non-interactive deploy.',
      livePhasePrep: '→ Checking content and building the site',
      livePrepOk: 'Checks and build OK.',
      livePhaseCommit: '→ Saving your changes',
      liveCommitOk: 'Changes saved.',
      liveSkipCommit: '→ No new files to save (sending existing updates).',
      liveNoCommitNeeded: '→ No new save needed.',
      livePhasePush: '→ Sending updates online',
      livePushOk: 'Updates sent.',
      livePhaseDeploy: '→ Refreshing the live site',
      liveDeployOk: 'Production deploy completed.',
      outputDetails: 'Technical details',
      testOutputDetails: 'Build test technical details',
      liveOutputDetails: 'Publishing technical details',
      liveIssues: {
        noRepo:
          'This project folder is not connected to online backup yet. Your operator sets this up during handoff.',
        noRemote:
          'Online publishing is not linked yet. Contact your operator — they connect GitHub and hosting during setup.',
        vercelLinkMissing:
          'The Vercel link is missing. Your operator must run “vercel link” from the project folder before retrying.',
        vercelLinkUnreadable:
          'The Vercel link cannot be read. Your operator must check permissions on .vercel/project.json.',
        vercelLinkInvalid:
          'The Vercel link is invalid. Your operator must recreate it safely with “vercel link”.',
        vercelProjectMissing: 'The Vercel link does not contain a project identifier.',
        vercelScopeMissing: 'The Vercel link does not contain a scope identifier.',
        vercelCliMissing:
          'The Vercel CLI is not installed. Your operator must install it before retrying.',
        vercelCliUnusable:
          'The Vercel CLI is installed but cannot be used or is incompatible. Your operator must repair or update it before retrying.',
        vercelAuthMissing:
          'The Vercel CLI is installed, but authentication is missing or invalid. Your operator must sign in again.',
        vercelProjectUnresolved:
          'The linked project is not accessible in the configured Vercel scope. Your operator must check the project, team, and permissions.'
      }
    },
    collections: {
      pageTitle: 'Studio · Collections',
      intro: 'Choose a collection to edit, reorder how they appear on the site, or create a new one.',
      title: 'Collections',
      editorialLegend: 'Public collection wording',
      homeEyebrow: 'Home eyebrow',
      homeEyebrowHint:
        'Optional. Overrides the localized “Collections” eyebrow above the collections block on the home page.',
      pageEyebrow: 'Collections page eyebrow',
      pageEyebrowHint:
        'Optional. Overrides the eyebrow on /collections. When empty, the Layout collections label remains the fallback.',
      saveEditorial: 'Save wording',
      count: '{count} collection file(s) in content/collections/',
      createLink: '+ Create new collection',
      empty: 'No collections yet.',
      itemCount: '{count} item(s)',
      orderLegend: 'Site order',
      orderHint:
        'Arrows reorder collections on the home page, sidebar, and /collections. Save to write sort_order into the YAML files.',
      moveUp: 'Move collection {position} up',
      moveDown: 'Move collection {position} down',
      saveOrder: 'Save ordering',
      deletedSuccess: 'Collection “{title}” deleted.',
      missingCollection: 'Collection “{id}” no longer exists. It may have been deleted.'
    },
    collectionsNew: {
      pageTitle: 'Studio · New collection',
      intro:
        'Create a new collection file under content/collections/. Use lowercase letters, numbers and hyphens for the collection id, for example summer-pieces.',
      title: 'New collection',
      introPanel: 'Choose which items belong in this curated group.',
      id: 'Collection id',
      idHint: 'Cannot be changed later. Becomes the file name and URL slug.',
      idPattern: 'Use lowercase letters, numbers and hyphens only.',
      titleField: 'Collection title',
      description: 'Collection description',
      includedItems: 'Included items',
      noItems: 'No items available.',
      createItemFirst: 'Create an item first',
      create: 'Create collection',
      cancel: 'Cancel'
    },
    collectionsEdit: {
      intro:
        'Edit this collection’s public text, choose items and set their order on the public collection page.',
      collectionId: 'Collection id: {id}',
      titleField: 'Collection title',
      description: 'Collection description',
      itemOrder: 'Item order',
      orderHint: 'The order below is used on the public collection page.',
      moveUp: 'Move item {position} up',
      moveDown: 'Move item {position} down',
      noItemsSelected: 'No items selected yet. Add items from the list below.',
      addItems: 'Add items',
      add: 'Add',
      remove: 'Remove',
      save: 'Save collection',
      back: 'Back to collections',
      delete: 'Delete collection',
      deleteConfirm:
        'Delete collection “{title}” ({id})? This removes the YAML file. You cannot undo this from Studio.'
    },
    items: {
      pageTitle: 'Studio · Items',
      intro: 'Choose an item to edit, reorder catalog cards, or create a new one.',
      title: 'Items',
      count: '{count} item file(s) in content/items/',
      createLink: '+ Create new item',
      namesLegend: 'Item names',
      namesHint: 'Choose how a single item and multiple items are named on public pages.',
      singular: 'Item name (singular)',
      plural: 'Item name (plural)',
      saveNames: 'Save item names',
      empty: 'No items yet.',
      orderLegend: 'Catalog order',
      orderHint:
        'Used on the public site when Catalog sort is set to Manual. Arrows reorder item cards; save to apply.',
      moveUp: 'Move item {position} up',
      moveDown: 'Move item {position} down',
      saveOrder: 'Save ordering',
      deletedSuccess: 'Item “{title}” deleted.',
      missingItem: 'Item “{id}” no longer exists. It may have been deleted.'
    },
    itemsNew: {
      pageTitle: 'Studio · New item',
      intro:
        'Create a new item file under content/items/. Use lowercase letters, numbers and hyphens for the item id, for example silver-ring.',
      title: 'New item',
      introPanel: 'Starter meta fields come from the preset you choose.',
      id: 'Item id',
      idHint: 'Cannot be changed later. Becomes the file name and URL slug.',
      idPattern: 'Use lowercase letters, numbers and hyphens only.',
      titleField: 'Item title',
      preset: 'Meta preset',
      description: 'Description',
      photo: 'Photo (optional)',
      photoHint: 'JPG, PNG or WebP. Saved as static/images/items/{id}.jpg',
      create: 'Create item',
      cancel: 'Cancel'
    },
    itemsEdit: {
      intro:
        'Edit this item’s public content. Upload a photo here or keep the image path field for advanced use.',
      preview: 'Preview item',
      itemId: 'Item id: {id}',
      uploadPhoto: 'Upload photo',
      uploadHint:
        'Saved as static/images/items/{id}.jpg (or .png / .webp). The image path updates automatically.',
      imagePath: 'Image path',
      imageAlt: 'Image description',
      gallery: 'Item gallery',
      galleryHint:
        'Reorder gallery images shown on the item page. The row with role “cover” is used as the cover; otherwise the first image is used.',
      galleryFile: 'Image path',
      galleryAlt: 'Image description',
      galleryRole: 'Role',
      galleryAdd: '+ Add image',
      galleryRemove: 'Remove',
      galleryMoveUp: 'Move image {position} up',
      galleryMoveDown: 'Move image {position} down',
      galleryEmpty: 'No gallery images yet. Add one with the button below.',
      galleryUpload: 'Append gallery image',
      galleryUploadHint:
        'Upload one JPG, PNG or WebP at a time. Saved under static/images/items/ without replacing existing images.',
      titleField: 'Item title',
      subtitle: 'Subtitle',
      status: 'Status',
      priceMode: 'Price mode',
      externalCtaLabel: 'External action label',
      externalCtaLabelHint:
        'Example: Buy on Etsy, Read on Amazon or Listen on Spotify. Leave both external action fields blank to hide the button.',
      externalCtaHref: 'External action URL',
      externalCtaHrefHint:
        'Use an absolute http or https URL. Both external action fields are required when either one is set.',
      description: 'Description',
      notice: 'Item notice',
      noticeHint: 'Leave empty to hide the notice on the item page.',
      details: 'Item details',
      detailsHint:
        'Add, rename and reorder rows shown in the Details block on the public item page. Use «Group › Row» (or «Group > Row») for a highlighted heading with indented sub-rows. Dropdowns suggest names and values already used in the catalog.',
      detailsEmpty: 'No detail rows yet. Add one with the button below.',
      detailLabel: 'Row name',
      detailValue: 'Value',
      detailAdd: '+ Add row',
      detailRemove: 'Remove',
      detailMoveUp: 'Move detail row {position} up',
      detailMoveDown: 'Move detail row {position} down',
      save: 'Save item',
      back: 'Back to items',
      delete: 'Delete item',
      deleteConfirm:
        'Delete item “{title}” ({id})? This removes the YAML file and any uploaded photo. You cannot undo this from Studio.'
    },
    itemSignalClouds: {
      title: 'Item Signal Clouds',
      hint: 'Use the global enabled clouds, choose an ordered list for this item, or show no clouds.',
      mode: 'Signal Cloud mode',
      inherit: 'Inherit global clouds',
      custom: 'Custom selection',
      none: 'No clouds',
      chooseMode: 'Choose a mode',
      invalidMode: 'The recovered mode is invalid. Choose an explicit mode to correct it.',
      orderHint: 'Choose existing definitions, including disabled ones. Move selections up or down to set their public order. Disabled clouds are retained but hidden from visitors.',
      empty: 'Custom mode requires at least one cloud. Add a cloud or choose another mode.',
      selection: 'Cloud {position}',
      add: 'Add a cloud',
      choose: 'Choose an existing cloud',
      disabled: 'Disabled',
      recovered: 'Recovered value: {value}',
      correct: 'Replace this selection with an existing cloud or remove it.',
      moveUp: 'Move cloud {position} up',
      moveDown: 'Move cloud {position} down',
      remove: 'Remove cloud {position}',
      draft: 'Custom selections are kept in this unsaved draft. Return to Custom to review or correct them; they are submitted only in Custom mode.',
      errors: {
        'reference-not-string': 'The recovered value is not a text ID.',
        'reference-blank': 'The recovered ID is blank.',
        'reference-unknown': 'This cloud is missing from the global definitions.',
        'reference-duplicate': 'This cloud is selected more than once.',
        'registry-identity-ambiguous': 'Global definitions contain ambiguous IDs. Correct the global definitions before saving a custom selection.'
      }
    },
    itemRelations: {
      title: 'Item relationships',
      hint: 'Connect this item to another catalog item. Search by title or id; the stable item id is saved.',
      empty: 'No relationships yet.',
      type: 'Relationship type',
      target: 'Target item',
      search: 'Search items by title or id',
      label: 'Display label',
      add: '+ Add relationship',
      remove: 'Remove',
      selfTarget: 'An item cannot target itself.',
      missingTarget: 'This target is missing; it may have been deleted or renamed.'
    },
    news: {
      pageTitle: 'Studio · News',
      intro: 'Choose a post to edit, reorder how posts appear on the site, or create a new one.',
      title: 'News',
      count: '{count} post file(s) in content/news/',
      createLink: '+ Create new post',
      empty: 'No news posts yet.',
      orderLegend: 'Site order',
      orderHint:
        'Arrows reorder posts on the home page, sidebar, and /news. Save to write sort_order into the YAML files. When manual order ties, the newest date wins.',
      moveUp: 'Move post {position} up',
      moveDown: 'Move post {position} down',
      saveOrder: 'Save ordering',
      deletedSuccess: 'Post “{title}” deleted.',
      missingPost: 'Post “{id}” no longer exists. It may have been deleted.'
    },
    newsNew: {
      pageTitle: 'Studio · New post',
      intro:
        'Create a new post under content/news/. Use lowercase letters, numbers and hyphens for the post id, for example spring-announcement.',
      title: 'New post',
      introPanel: 'Posts appear on /news. Use manual ordering on the news list page or rely on publication date.',
      id: 'Post id',
      idHint: 'Cannot be changed later. Becomes the file name and URL slug.',
      idPattern: 'Use lowercase letters, numbers and hyphens only.',
      titleField: 'Post title',
      date: 'Publication date',
      dateHint: 'Use YYYY-MM-DD format.',
      excerpt: 'Excerpt (optional)',
      excerptHint: 'Short teaser shown on the news list page.',
      body: 'Body',
      photo: 'Photo (optional)',
      photoHint: 'JPG, PNG or WebP. Saved as static/images/news/{id}.jpg',
      imageAlt: 'Image description',
      create: 'Create post',
      cancel: 'Cancel'
    },
    newsEdit: {
      markdownHint: 'Safe Markdown; the original source is preserved.',
      markdownPreview: 'Markdown preview',
      intro: 'Edit this post’s public content. Upload a photo here or keep the image path field for advanced use.',
      preview: 'Preview post',
      postId: 'Post id: {id}',
      uploadPhoto: 'Upload photo',
      uploadHint:
        'Saved as static/images/news/{id}.jpg (or .png / .webp). The image path updates automatically.',
      imagePath: 'Image path',
      imageAlt: 'Image description',
      titleField: 'Post title',
      date: 'Publication date',
      excerpt: 'Excerpt',
      excerptHint: 'Short teaser shown on the news list page. Leave empty to use the first line of the body.',
      body: 'Body',
      save: 'Save post',
      back: 'Back to news',
      delete: 'Delete post',
      deleteConfirm:
        'Delete post “{title}” ({id})? This removes the YAML file and any uploaded photo. You cannot undo this from Studio.'
    },
    about: {
      pageTitle: 'Studio · About',
      intro: 'Edit the public about page at /about. Use it for studio story, process and background. Visibility on the home page is set under Site → Layout.',
      titleField: 'Page title',
      introField: 'Introduction',
      portraitLegend: 'Author portrait (optional)',
      showPortrait: 'Show the photo on the about page',
      portraitUpload: 'Upload photo',
      portraitUploadHint: 'JPEG, PNG or WebP. If display is off, the photo stays saved but hidden on the public site.',
      portraitAlt: 'Photo alt text',
      portraitCaption: 'Visible photo caption',
      portraitCaptionHint: 'Optional. Supports Atelier Mark and appears below the portrait.',
      sectionLegend: 'Optional section',
      sectionHeading: 'Section heading',
      sectionBody: 'Section body',
      save: 'Save about page'
    },
    catalog: {
      pageTitle: 'Studio · Catalog',
      intro:
        'How the public catalog presents itself: copy, sort order and home preview. Individual item content is managed under Items.',
      presentationLegend: 'Catalog page',
      eyebrow: 'Home catalog eyebrow',
      eyebrowHint: 'Optional label above the catalog section title on the home page. The /catalog page uses the label set under Site → Layout.',
      titleField: 'Page title',
      titleHint: 'Optional title for /catalog. Leave empty to show the item count and name automatically, for example “3 creations”.',
      introField: 'Intro text',
      introHint: 'Shown in the home catalog section and on /catalog. Leave empty for the theme default (on /catalog only).',
      listingLegend: 'Listing',
      sort: 'Sort order',
      sortManual: 'Manual (sort_order in item file, then title)',
      sortTitleAsc: 'Title A → Z',
      sortTitleDesc: 'Title Z → A',
      homeLimit: 'Home limit',
      homeLimitHint: 'How many cards to show on the home page when catalog is in the main column. 0 = all, max {max}.',
      save: 'Save catalog settings'
    },
    signals: {
      pageTitle: 'Studio · Signal Clouds',
      intro:
        'Edit visitor questions and answer labels. Question ids and answer ids stay fixed so existing item pages remain stable.',
      question: 'Question',
      hint: 'Hint',
      answer: 'Answer · {id}',
      faqTitle: 'Public FAQ',
      faqQuestionHint:
        'The public FAQ question reuses the Signal Cloud question above. It is not duplicated.',
      faqVisible: 'Show on the public FAQ page',
      faqAnswer: 'Public answer',
      faqAnswerHint: 'Required when this FAQ is visible.',
      faqGroup: 'Group',
      faqGroupHint: 'Optional heading used to group related FAQ entries.',
      faqOrder: 'Order',
      faqOrderHint: 'Optional whole number. Lower numbers appear first.',
      save: 'Save Signal Clouds',
      enabled: 'Show on item pages',
      remove: 'Remove signal',
      removeConfirm:
        'Remove signal "{id}"? It will be deleted from config/signal-clouds.yaml. Restore from Git if needed.'
    },
    common: {
      preview: 'Preview',
      localOnly: 'Local only.',
      productionReadonly: 'Production is read-only.',
      previewFirst: 'Preview first.',
      publishWhenReady: 'Publish when ready.',
      keepBackups: 'Keep backups.',
      desktopClient: 'Atelier Desktop (clients).'
    }
  },
  presets: {
    appearance: {
      warm: 'Warm atelier (default)',
      neutral: 'Neutral paper',
      dark: 'Dark studio',
      noir: 'Noir',
      intimate: 'Intimate editorial',
      space: 'Shared universe',
      'funny-coloured': 'Funny coloured',
      custom: 'Custom colors'
    },
    font: {
      system: 'System (local sans-serif)',
      inter: 'Inter (modern sans-serif)',
      'source-serif': 'Source Serif 4 (editorial serif)',
      fraunces: 'Fraunces (artisan serif)',
      'dm-sans': 'DM Sans (clean sans-serif)',
      lora: 'Lora (elegant serif)'
    },
    items: {
      default: 'General object',
      handmade: 'Handmade / craft',
      artwork: 'Artwork / visual art',
      jewelry: 'Jewelry',
      print: 'Print / edition',
      furniture: 'Furniture / object design',
      writing: 'Writing / creative project'
    }
  },
  fields: {
    id: 'Id',
    collectionId: 'Collection id',
    itemId: 'Item id',
    siteTitle: 'Site title',
    tagline: 'Tagline',
    language: 'Language',
    notice: 'Public notice',
    footerNote: 'Footer note',
    emailAddress: 'Contact email',
    emailLabel: 'Email button label',
    emailSubjectPrefix: 'Email subject prefix',
    whatsappPhone: 'WhatsApp phone number',
    whatsappLabel: 'WhatsApp button label',
    collectionTitle: 'Collection title',
    collectionDescription: 'Collection description',
    itemTitle: 'Item title',
    newsId: 'Post id',
    newsTitle: 'Post title',
    newsDate: 'Publication date',
    newsBody: 'Post body',
    description: 'Description',
    itemNameSingular: 'Item name (singular)',
    itemNamePlural: 'Item name (plural)',
    aboutTitle: 'About page title'
  },
  server: {
    authoringRevisionRequired: 'A valid form revision is required. Copy your edits, reload the page and reconcile before retrying. Uploaded files may need to be selected again.',
    authoringRevisionConflict: 'This document changed or was deleted after this form loaded. Your submitted edits are preserved. Copy them, reload the page and reconcile with the current version before retrying. Uploaded files may need to be selected again.',
    authoringCreationConflict: 'An Item with this ID was created while this form was open. Your submitted values are preserved. Reload and review that Item, or choose another ID. Uploaded files may need to be selected again.',
    authoringReload: 'Reload the page to reconcile',
    saveSuccess: 'Saved successfully. Structural validation passed. Refresh the preview tab to see changes.',
    saveValidationProblem: 'Saved, but validation reported a problem:\n{output}',
    saveSiteError: 'Could not save site settings.',
    saveLanguageError: 'Could not save language.',
    saveContactError: 'Could not save contact settings.',
    saveSocialSuccess: 'Social links saved.',
    saveSocialConflict: 'Social links changed since this page was loaded. Reload the page before saving again.',
    saveSocialError: 'Could not save social links.',
    saveFooterError: 'Could not save footer.',
    saveLayoutError: 'Could not save layout.',
    saveAppearanceError: 'Could not save appearance.',
    saveHeroBannerSuccess: 'Hero banner saved.',
    saveHeroBannerError: 'Could not save hero banner.',
    saveAboutError: 'Could not save about page.',
    saveCatalogError: 'Could not save catalog settings.',
    saveCloudsError: 'Could not save Signal Clouds.',
    removeCloudError: 'Could not remove signal.',
    cloudDeletionRegistryUnreadable: 'Cannot verify Cloud deletion: config/signal-clouds.yaml is unreadable or malformed. Restore a valid registry and retry.',
    cloudDeletionRegistryInvalid: 'Cannot verify Cloud deletion ({ids}): registry identities are malformed or ambiguous. Resolve the identities and retry.',
    cloudDeletionSourceUnreadable: 'Cannot verify Cloud deletion: {source} is unreadable or malformed. Restore a readable YAML object and retry.',
    cloudDeletionReferenced: 'Cloud "{cloudId}" is referenced by {source}. Remove its explicit association before deleting the Cloud, or disable the Cloud instead.',
    cloudDeletionAssociationInvalid: 'Cannot verify {source}: invalid associations at {indexes}. Correct the associations and retry.',
    cloudDeletionBlocked: 'Cannot delete Clouds ({ids}).\n{details}',
    cloudRemoved: 'Signal removed. Refresh the preview to confirm item pages.',
    saveItemError: 'Could not save item.',
    saveItemNamesError: 'Could not save item names.',
    saveItemOrderError: 'Could not save item order.',
    deleteItemError: 'Could not delete item.',
    saveCollectionError: 'Could not save collection.',
    saveCollectionOrderError: 'Could not save collection order.',
    saveCollectionsEditorialError: 'Could not save collection wording.',
    deleteCollectionError: 'Could not delete collection.',
    saveNewsOrderError: 'Could not save news post order.',
    deleteNewsError: 'Could not delete news post.',
    createItemError: 'Could not create item.',
    createCollectionError: 'Could not create collection.',
    createNewsError: 'Could not create news post.',
    itemNotFound: 'Item not found',
    collectionNotFound: 'Collection not found',
    saveNewsError: 'Could not save news post.',
    newsNotFound: 'News post not found'
  },
  errors: {
    required: '{label} is required.',
    idFormat: '{label} must use lowercase letters, numbers and hyphens only.',
    yamlObject: '{path} must contain a YAML object.',
    itemExists: 'An item with id "{id}" already exists.',
    itemOrderEmpty: 'Item order cannot be empty.',
    itemOrderDuplicate: 'Item order contains duplicate ids.',
    itemOrderIncomplete: 'Item order must include every catalog item.',
    itemInCollections:
      'Cannot delete this item: it is used in collections {collections}. Remove it from those collections first.',
    collectionExists: 'A collection with id "{id}" already exists.',
    collectionNotFound: 'Collection not found.',
    collectionOrderEmpty: 'Collection order cannot be empty.',
    collectionOrderDuplicate: 'Collection order contains duplicate ids.',
    collectionOrderIncomplete: 'Collection order must include every collection.',
    newsOrderEmpty: 'News post order cannot be empty.',
    newsOrderDuplicate: 'News post order contains duplicate ids.',
    newsOrderIncomplete: 'News post order must include every news post.',
    newsNotFound: 'News post “{id}” not found.',
    metaLabelRequired: 'Each detail row needs a name.',
    galleryRowMismatch: 'Gallery image row count mismatch.',
    galleryImageFileRequired: 'Each gallery image row needs an image path.',
    galleryImagesRequired: 'Add at least one gallery image.',
    relationRowMismatch: 'Relationship row count mismatch.',
    relationFieldsRequired: 'Each relationship needs a non-empty type and target item.',
    relationSelfTarget: 'An item cannot target itself.',
    relationMissingTarget: 'Target item “{target}” is missing; it may have been deleted or renamed.',
    relationDuplicate: 'Duplicate relationship: this type already targets “{target}”.',
    collectionNeedsItems: 'Choose at least one item for this collection.',
    newsExists: 'A news post with id "{id}" already exists.',
    newsBodyFormatChange: 'The News body format cannot be changed through this form.',
    newsDateInvalid: 'Publication date must use YYYY-MM-DD format.',
    imageType: 'Use a JPG, PNG or WebP image.',
    imageRequired: 'Choose an image file to upload.',
    imageSize: 'Image must be 5 MB or smaller.',
    imageUploadRemoveConflict: 'Choose either a new image or removal, not both.',
    missingCatalog: 'config/catalog.yaml is missing a catalog object.',
    missingCollectionsEditorial: 'config/collections.yaml is missing a collections object.',
    missingAbout: 'config/about.yaml is missing an about object.',
    missingSignalClouds: 'config/signal-clouds.yaml is missing signal_clouds.',
    missingSite: 'config/site.yaml is missing a site object.',
    aboutTitleRequired: 'About page title is required.',
    catalogHomeLimitInvalid: 'Home limit must be 0 (show all) or a whole number from 1 to {max}.',
    catalogHomeLimitMax: 'Home limit cannot exceed {max}.',
    heroBannerImageRequired: 'Upload a banner image or turn off display.',
    heroBannerFocalPointInvalid:
      'Hero banner focal point must use x and y values from 0 to 1.',
    contactEmailRequired: 'Contact email is required when email contact is enabled.',
    contactWhatsappRequired: 'WhatsApp phone number is required when WhatsApp contact is enabled.',
    socialUrlInvalid: 'Enter a valid http or https URL for {network}.',
    footerLinkHrefRequired: 'Link "{label}" in column "{column}" needs a URL or path.',
    footerLinkHrefInvalid:
      'Link "{label}" in column "{column}" must start with "/" or be a valid http or https URL.',
    layoutPresetInvalid: 'Layout preset must be single-column or catalog-sidebar.',
    layoutLatestNewsCountInvalid: 'Latest news count must be an integer from 1 to {max}.',
    layoutBlockPlacementsInvalid: 'Every destination must be main column, sidebar or menu.',
    layoutBlockPlacementsRequired: 'Every enabled element needs at least one destination.'
  },
  doctor: {
    foundCount: 'Atelier-Kit content doctor found {count} thing(s) to review before publishing:',
    foundNothing: 'Atelier-Kit content doctor found nothing obvious to review before publishing.',
    fileLabel: 'File: {source}',
    currentLabel: 'Current: "{detail}"',
    footerReminders: 'These notes are reminders, not errors. The site may still run locally.',
    footerValidate: 'Check structure with: npm run content:validate',
    footerStrict: 'Fail on these notes before launch with: npm run content:doctor -- --strict',
    footerVerbose: 'Show technical details with: npm run content:doctor -- --verbose',
    missingFile: {
      title: 'Missing file',
      problem: 'A required content file is missing.',
      action: 'Restore the file or recreate the site content from the Atelier-Kit docs.'
    },
    unreadableFile: {
      title: 'Unreadable file',
      problemFormat: 'This file contains a formatting problem.',
      problemStructure: 'This file could not be read as a normal content file.',
      actionFormat: 'Open the file and fix the formatting issue shown below, or compare it with a working example file.',
      actionStructure: 'Open the file and check that the content structure matches the other config or item files.'
    },
    fields: {
      siteName: 'Site title',
      siteTagline: 'Site tagline',
      siteNotice: 'Site notice',
      siteFooter: 'Footer note',
      siteLanguage: 'Site language',
      emailLabel: 'Email button label',
      emailAddress: 'Contact email',
      emailSubject: 'Email subject prefix',
      whatsappLabel: 'WhatsApp button label',
      whatsappPhone: 'WhatsApp phone number',
      itemId: 'Item id',
      itemTitle: 'Item title',
      itemDescription: 'Item description',
      itemSubtitle: 'Item subtitle',
      itemStatus: 'Item status',
      itemNotice: 'Item notice',
      itemImageAlt: 'Image description',
      newsId: 'Post id',
      newsTitle: 'Post title',
      newsExcerpt: 'Post excerpt',
      newsBody: 'Post body',
      metaLabel: 'Detail field',
      signalQuestion: 'Visitor question',
      signalHint: 'Visitor question hint',
      signalAnswer: 'Answer choice',
      signalQuestionId: 'Visitor question id',
      contentField: 'Content field'
    },
    warnings: {
      starterText: {
        problem: '{title} still looks like starter or placeholder text.',
        action: 'Open {source} and update {field} with real content.'
      },
      defaultQuestionLabel: 'Question {index}',
      metaFallbackLabel: 'Detail {index}',
      siteDemoTitle: {
        title: 'Site title',
        problem: 'The public site title still contains the word "demo".',
        action: 'Open config/site.yaml and set the real name visitors should see.'
      },
      editorialMarkup: {
        title: 'Editorial markup',
        problem: 'A site text field contains invalid Atelier Mark tags: {detail}',
        action:
          'Open Studio → Site identity and fix the highlighted tags, or remove the { and } markers.'
      },
      siteNoticeStarter: {
        title: 'Site notice banner',
        problem: 'Visitors still see a starter notice at the top of the site.',
        action:
          'Open config/site.yaml and replace the notice with real text, or clear it if you do not need a banner.'
      },
      siteNoticeActive: {
        title: 'Site notice banner',
        problem: 'A notice banner is still visible to visitors.',
        action: 'Open config/site.yaml and confirm the notice text is intentional before publishing.'
      },
      contactEmailPlaceholder: {
        title: 'Contact email',
        problem: 'Visitors would still contact the starter address hello@example.com.',
        action: 'Open config/contact.yaml and set the real email address for Visitor Brief messages.'
      },
      whatsappMissingPhone: {
        title: 'WhatsApp contact',
        problem: 'WhatsApp contact is turned on, but no usable phone number is set.',
        action: 'Open config/contact.yaml and add a phone number, or turn WhatsApp contact off.'
      },
      signalCloudOptions: {
        title: 'Visitor question "{label}"',
        problem: 'This visitor question needs at least two answer choices.',
        action: 'Open config/signal-clouds.yaml and add more answer options for this question.'
      },
      metaPlaceholder: {
        title: '{label} on "{itemTitle}"',
        problem: '"{label}" still looks like placeholder text.',
        action: 'Open {source} and replace "{label}" with real information about this item.'
      },
      itemsFolderMissing: {
        title: 'Items folder',
        problem: 'The site does not have an items folder yet.',
        action: 'Create at least one item with npm run item:new or add a YAML file under content/items/.'
      },
      itemsFolderEmpty: {
        title: 'Items folder',
        problem: 'The site does not contain any items yet.',
        action: 'Create at least one item with npm run item:new before publishing.'
      },
      itemFieldStarter: {
        title: '{fieldTitle} for "{itemTitle}"',
        problem: '{fieldTitle} still looks like starter or placeholder text.',
        action: 'Open {source} and update {fieldTitle} with real content.'
      },
      itemTestId: {
        title: 'Item "{itemTitle}"',
        problem: 'This item id looks like a test or sample entry.',
        action: 'Create a real item with npm run item:new or rename this item id before publishing.'
      },
      itemPlaceholderImage: {
        title: 'Image for "{itemTitle}"',
        problem: 'This item still uses the neutral placeholder image.',
        action: 'Add a real photo to static/images/items/ and update the image path in this item file.'
      },
      itemDraftStatus: {
        title: 'Publication status for "{itemTitle}"',
        problem: 'This item is still marked as "{status}".',
        action:
          'Open this item file and set a public-ready status such as "available", or remove the status if you do not use it.'
      },
      itemShortDescription: {
        title: 'Description for "{itemTitle}"',
        problem: 'The item description is very short and may feel unfinished to visitors.',
        action: 'Open this item file and add a clearer description of the object, artwork or project.'
      },
      itemNoMeta: {
        title: 'Details for "{itemTitle}"',
        problem: 'This item has no extra detail fields yet.',
        action: 'Add helpful details such as material, dimensions, availability or technique in the item file.'
      },
      itemRelation: {
        action: 'Open {source} and correct or remove this relationship.',
        structure: {
          title: 'Item relationship format',
          problem: 'An item relationship is incomplete or has an unsupported value format.'
        },
        'missing-target': {
          title: 'Item relationship target',
          problem: 'Item “{item}” uses “{type}” to point to “{target}”, but that item does not exist.'
        },
        'self-reference': {
          title: 'Item relationship points to itself',
          problem: 'Item “{item}” uses “{type}” to point back to itself.'
        },
        duplicate: {
          title: 'Duplicate item relationship',
          problem: 'Item “{item}” repeats the “{type}” relationship to “{target}” first declared at relations[{firstIndex}].'
        }
      },
      newsFieldStarter: {
        title: '{fieldTitle} for "{postTitle}"',
        problem: '{fieldTitle} still looks like starter or placeholder text.',
        action: 'Open {source} and update {fieldTitle} with real content.'
      },
      newsTestId: {
        title: 'Post id for "{postTitle}"',
        problem: 'This post id still looks like a test or sample entry.',
        action: 'Rename the post id and file before publishing, or confirm it is intentional.'
      },
      newsPlaceholderImage: {
        title: 'Image for "{postTitle}"',
        problem: 'This post still uses a placeholder image path.',
        action: 'Upload a real photo in Studio or update image_file in the post file.'
      },
      newsShortBody: {
        title: 'Body for "{postTitle}"',
        problem: 'The post body is very short.',
        action: 'Add more context so visitors understand the announcement.'
      }
    }
  },
  publish: {
    title: 'Atelier-Kit publish prep',
    intro: 'This runs validation, doctor, check and build.',
    stepValidation: 'Structural validation',
    stepDoctor: 'Content Doctor',
    stepCheck: 'Type and Svelte checks',
    stepBuild: 'Production build',
    stepDeploy: 'Vercel production deploy',
    vercelCliMissing:
      'Local Vercel CLI not found at {path}. Run npm ci before deploying; production deploy will not download an undeclared CLI.',
    complete: 'Publish prep complete.',
    previewHint: 'Preview locally with: npm run preview',
    deployHint: 'Deploy to Vercel with: npm run publish -- --deploy'
  },
  validate: {
    ok: 'Atelier-Kit content validation OK.',
    yamlMustBeObject: '{path} must contain a YAML object.',
    yamlReadError: 'Cannot read {path}: {message}',
    missingField: '{source}: missing or invalid "{field}".',
    duplicate: 'Duplicate {label}: {value}',
    metaMustBeArray: '{source}: "{pathLabel}" must be an array when provided.',
    metaEntryMustBeObject: '{source}: "{entryPath}" must be an object.',
    metaEntryNeedsValueOrChildren:
      '{source}:{entryPath}: meta entry must have either a non-empty "value" or non-empty "children".',
    missingSiteObject: '{source}: missing "site" object.',
    editorialMarkupInvalid: '{source}: invalid Atelier Mark markup: {detail}',
    appearanceMustBeObject: '{source}: site.appearance must be an object when present.',
    appearancePresetInvalid: '{source}: site.appearance.preset must be one of: warm, neutral, dark, noir, intimate, space, funny-coloured, custom.',
    appearanceColorInvalid: '{source}: site.appearance.{field} must be a hex color like #f8f0e4.',
    appearanceBackgroundInvalid: '{source}: site.appearance.background_image must be a path under /images/site/.',
    appearanceFontPresetInvalid:
      '{source}: site.appearance.font_preset must be one of: system, inter, source-serif, fraunces, dm-sans, lora.',
    appearanceBackgroundFitInvalid:
      '{source}: site.appearance.background_fit must be one of: top, center, contain.',
    appearanceSignalOptionStyleInvalid: '{source}: site.appearance.signal_option_style must be one of: standard, cloud.',
    analyticsMustBeObject: '{source}: site.analytics must be an object when present.',
    analyticsProviderInvalid: '{source}: site.analytics.provider must be "vercel".',
    analyticsEnabledInvalid: '{source}: site.analytics.enabled must be true or false.',
    siteUrlInvalid: '{source}: site.url must be a valid http or https URL.',
    ogImageInvalid: '{source}: site.og_image must be a non-empty string when provided.',
    ogImageUrlInvalid: '{source}: site.og_image must be a valid http or https URL.',
    ogImagePathInvalid: '{source}: site.og_image must be a path under /images/ or a full https URL.',
    siteFaviconInvalid: '{source}: site.favicon must be a path under /images/site/ when provided.',
    missingCatalogObject: '{source}: missing "catalog" object.',
    missingCollectionsObject: '{source}: missing "collections" object.',
    catalogSortInvalid:
      '{source}: catalog.sort must be one of: manual, title_asc, title_desc.',
    catalogHomeLimitInvalid:
      '{source}: catalog.home_limit must be an integer from 1 to {max} when provided (or omit the field to show all).',
    catalogEyebrowInvalid: '{source}: catalog.eyebrow must be a string when provided.',
    catalogTitleInvalid: '{source}: catalog.title must be a string when provided.',
    catalogIntroInvalid: '{source}: catalog.intro must be a string when provided.',
    collectionsEditorialFieldInvalid: '{source}: collections.{field} must be a string when provided.',
    routeSegmentUnsupported:
      '{source}: route_segment is intentionally not supported in Atelier-Kit 1.0. Items live under /items.',
    missingSignalCloudsArray: '{source}: missing "signal_clouds" array.',
    cloudMustBeObject: '{source}: every cloud must be an object.',
    cloudOptionsRequired: '{source}:{cloudId}: options must be a non-empty array.',
    optionMustBeObject: '{source}:{cloudId}: every option must be an object.',
    cloudFaqMustBeObject: '{source}:{cloudId}: faq must be an object when provided.',
    cloudFaqVisibleMustBeBoolean:
      '{source}:{cloudId}: faq.visible must be true or false when provided.',
    cloudFaqAnswerRequired:
      '{source}:{cloudId}: faq.answer is required and must not be empty when faq.visible is true.',
    cloudFaqAnswerMustBeString:
      '{source}:{cloudId}: faq.answer must be a string when provided.',
    cloudFaqGroupMustBeString:
      '{source}:{cloudId}: faq.group must be a string when provided.',
    cloudFaqOrderMustBeInteger:
      '{source}:{cloudId}: faq.order must be a non-negative whole number when provided.',
    missingAboutObject: '{source}: missing "about" object.',
    sectionMustBeObject: '{sectionSource}: section must be an object.',
    missingContactObject: '{source}: missing "contact" object.',
    contactEmailMustBeObject: '{source}: "contact.email" must be an object when provided.',
    contactWhatsappMustBeObject: '{source}: "contact.whatsapp" must be an object when provided.',
    missingSocialObject: '{source}: missing "social" object.',
    socialLinksMustBeArray: '{source}: "social.links" must be an array.',
    socialLinkMustBeObject: '{source}: link must be an object.',
    socialLinkIdInvalid: '{source}: id must be one of: instagram, facebook, x, github (got "{id}").',
    socialLinkUrlInvalid: '{source}: url must be a valid http or https URL.',
    missingFooterObject: '{source}: missing "footer" object.',
    footerColumnsMustBeArray: '{source}: "footer.columns" must be an array when provided.',
    footerColumnMustBeObject: '{source}: column must be an object.',
    footerColumnLinksMustBeArray: '{source}: links must be an array when provided.',
    footerLinkMustBeObject: '{source}: link must be an object.',
    itemExternalCtaMustBeObject: '{source}: external_cta must be an object when provided.',
    itemExternalCtaHrefInvalid: '{source}: external_cta.href must be an absolute http or https URL.',
    itemExternalCtaLabelRequired: '{source}: external_cta.label must be a non-empty string.',
    footerLinkHrefInvalid: '{source}: href must start with "/" or be a valid http or https URL.',
    footerLinkLabelRequired: '{source}: link label must not be empty when href is set.',
    footerFieldMustBeString: '{source}: footer.{field} must be a string when provided.',
    footerShowSocialInvalid: '{source}: footer.show_social must be true or false when provided.',
    missingLayoutObject: '{source}: missing "layout" object.',
    layoutPresetInvalid: '{source}: layout.preset must be "single-column" or "catalog-sidebar".',
    layoutBlocksMustBeObject: '{source}: layout.blocks must be an object when provided.',
    layoutBlockMustBeObject: '{source}: layout block must be an object.',
    layoutBlockIdInvalid: '{source}: invalid layout block id.',
    layoutBlockEnabledInvalid: '{source}: enabled must be true or false when provided.',
    layoutBlockPlacementInvalid: '{source}: placement must be "main", "sidebar" or "menu" when provided.',
    layoutBlockPlacementsMustBeArray: '{source}: placements must be an array when provided.',
    layoutBlockPlacementsItemInvalid: '{source}: every placement must be "main", "sidebar" or "menu".',
    layoutBlockPlacementsDuplicate: '{source}: placements must not contain duplicates.',
    layoutBlockPlacementsAmbiguous: '{source}: placement and placements must not be provided together.',
    layoutBlockPlacementsRequired: '{source}: an enabled block must have at least one placement.',
    layoutBlockLabelInvalid: '{source}: label must be a string when provided.',
    layoutHomeMustBeObject: '{source}: layout.home must be an object when provided.',
    layoutHomeShowInvalid:
      '{source}: layout.home.show must be "collections", "catalog", or "both" when provided.',
    layoutSidebarMustBeObject: '{source}: layout.sidebar must be an object when provided.',
    layoutSidebarFlagInvalid: '{source}: layout.sidebar.{field} must be true or false when provided.',
    layoutLatestNewsCountInvalid:
      '{source}: layout.sidebar.latest_news_count must be an integer from 1 to {max} when provided.',
    missingLegalObject: '{source}: missing "legal" object.',
    legalPagesMustBeObject: '{source}: "legal.pages" must be an object.',
    legalPageMustBeObject: '{source}: page must be an object.',
    itemsDirMissing: 'content/items directory does not exist.',
    itemsDirEmpty: 'content/items must contain at least one .yaml item.',
    imageFileMustStartWithSlash: '{source}: image_file must start with "/".',
    imageFileMissing: '{source}: image_file does not exist in static/: {imageFile}',
    collectionIdInvalid: '{source}: id must use lowercase letters, numbers and single hyphens only.',
    collectionIdFilenameMismatch: '{source}: id must match filename "{expectedId}".',
    collectionItemsRequired: '{source}: "items" must be a non-empty array.',
    collectionItemRefInvalid: '{itemSource}: item reference must be a non-empty string.',
    collectionItemRefUnknown: '{itemSource}: unknown item id "{itemId}".',
    newsIdInvalid: '{source}: id must use lowercase letters, numbers and single hyphens only.',
    newsIdFilenameMismatch: '{source}: id must match filename "{expectedId}".',
    newsDateInvalid: '{source}: date must use YYYY-MM-DD format.',
    newsSortOrderInvalid: '{source}: sort_order must be a whole number when present.',
    newsBodyFormatInvalid: '{source}: invalid body_format; use atelier-mark or markdown (standard News only).',
    newsReadingFormatInvalid:
      '{source}: reading_format must be one of: book (got "{value}").',
    newsReadingBlocksMustBeArray:
      '{source}: reading_blocks must be an array.',
    newsReadingBlocksMustNotBeEmpty:
      '{source}: reading_blocks must contain at least one block.',
    newsReadingBlockMustBeObject:
      '{blockSource}: block must be an object.',
    newsReadingBlockTypeInvalid:
      '{blockSource}: type "{value}" is not a supported structured-reading block type.',
    newsReadingColophonRoleInvalid:
      '{blockSource}: colophon role "{value}" is not supported.',
    newsReadingBlockTextInvalid:
      '{blockSource}: text must be a non-empty string.',
    newsReadingBlockDropCapInvalid:
      '{blockSource}: drop_cap must be a boolean when present.',
    newsReadingBlockDropCapOnlyParagraph:
      '{blockSource}: drop_cap is allowed only on paragraph blocks.',
    newsReadingBlockRoleOnlyColophon:
      '{blockSource}: role is allowed only on colophon blocks.'
  },
  wizard: {
    usageTitle: 'Usage:',
    fieldRequired: 'This field is required.',
    chooseUseCase: 'Choose a use case:',
    templatePrompt: 'Template number or id:',
    chooseValidTemplate: 'Choose a valid template number or id.',
    setupSummary: 'Setup summary:',
    mode: 'Mode',
    target: 'Target',
    template: 'Template',
    siteTitle: 'Site title',
    tagline: 'Tagline',
    language: 'Language',
    email: 'Email',
    whatsapp: 'WhatsApp',
    whatsappDisabled: 'disabled',
    firstItemTitle: 'First item title',
    collectionTitle: 'Collection title',
    complete: 'Guided setup complete.',
    nextSteps: 'Next steps:',
    replaceBeforePublish: 'Replace starter images and any remaining placeholder text before publishing.',
    strictDoctorHint: 'For a public launch pass, run: npm run content:doctor -- --strict',
    validationSkipped: 'Validation skipped until dependencies are installed in the new client site.',
    introTitle: 'Atelier-Kit guided setup',
    introBody: 'Answer a few questions to generate starter site content.',
    introNote: 'You can still edit files later if needed.',
    targetFolder: 'Target folder (relative path)',
    whatsappPhone: 'WhatsApp phone number (optional)',
    notice: 'Public site notice (optional, empty hides it)',
    firstItemOptional: 'First item title (optional)',
    collectionOptional: 'Collection title (optional)',
    confirmProceed: 'Proceed with this setup?',
    templates: {
      writing: 'Writing / author showcase',
      artwork: 'Artwork / visual art showcase',
      handmade: 'Handmade / craft showcase',
      jewelry: 'Jewelry showcase',
      collector: 'Collector showcase',
      furniture: 'Furniture / object design showcase',
      genealogy: 'Genealogy / family archive showcase'
    }
  },
  visitor: {
    giadaUi: {
      navLabel: 'GiadaWare UI',
      title: 'GiadaWare UI in Atelier-Kit',
      eyebrow: 'Atelier-Kit Public Demo',
      intro:
        'GiadaWare User Interface is a Svelte component library built on a simple principle: the application owns the domain; the library owns only the UI.',
      packageOwns:
        'GiadaWare UI owns reusable presentation, interaction semantics, accessibility, controlled state, styling and CSS custom properties, with deterministic behavior between SSR and hydration.',
      consumerOwns:
        'The consuming application owns application state and domain logic, routing, fetch, persistence, form actions, localization and workflows.',
      scope:
        'The goal is a small, readable and verifiable surface, where each component has an explicit contract and preserves native Web semantics as far as possible.',
      ownershipTitle: 'A clear division of responsibility',
      contractsTitle: 'Components are public APIs',
      contracts:
        'Props, types, accessible behavior, focus, SSR/hydration and CSS hooks are part of the contract. The public surface described here uses one component entry point and a separate CSS import; internal organization stays internal.',
      guide:
        'The repository includes a Developer Interface Guide maintained in English and Italian, and a suite covering TypeScript contracts, SSR, browser behavior, hydration, accessibility and real package consumption.',
      incubationTitle: 'Still in incubation',
      incubation:
        'The repository is public, but the package is not published on a registry. The aim is to let the contract mature before treating it as a stable product.',
      direction: 'Reusable presentation. Explicit contracts. Consumer-owned application logic.',
      examplesTitle: 'Three examples in Atelier-Kit',
      examplesNote:
        'Atelier-Kit consumes an earlier pinned package artifact (3980787). These three samples may use imports different from the project overview, including RelationshipGraph from /visitor.',
      map: {
        alt:
          'GiadaWare UI component map: five groups of presentation components, public component and CSS entry points, and the division of ownership between library and application.',
        caption:
          'GiadaWare UI — Current Component Map. Labels in the image are English. The map presents the project overview; this page demonstrates only three components.',
        open: 'Open full-size map',
        summary: 'Read the component map as text',
        core: 'Core / Status',
        media: 'Media & Interaction',
        forms: 'Form Controls',
        layout: 'Layout & Structure',
        ordered: 'Ordered Collection / Reordering',
        imports: 'Public entry points: components from the package root; CSS through a separate import.'
      },
      linksLabel: 'GiadaWare UI resources',
      repository: 'Source repository',
      interfaceGuide: 'Interface guide',
      livingDemo: 'Living consumer demo documentation',
      social: {
        description:
          'GiadaWare UI presents the small icon. Atelier-Kit supplies the destination and the localized accessible label.',
        label: 'GiadaWare UI source repository on GitHub'
      },
      status: {
        description:
          'Try local sample feedback. Atelier-Kit decides when to show and clear it; GiadaWare UI supplies reusable feedback semantics. Nothing is saved, requested or persisted.',
        show: 'Show sample feedback',
        clear: 'Clear sample feedback',
        message: 'Sample feedback only. Nothing has been saved.'
      },
      graph: {
        description:
          'A tiny illustrative graph: selection and activation stay on this page. Atelier-Kit owns domain conversion and route decisions; GiadaWare UI owns neutral graph interaction and presentation. These nodes do not navigate or persist changes.',
        idea: 'Idea',
        study: 'Study',
        work: 'Work',
        region: 'Illustrative relationships',
        controls: 'Graph controls',
        zoomIn: 'Zoom in',
        zoomOut: 'Zoom out',
        resetView: 'Reset view',
        fitGraph: 'Fit graph',
        panUp: 'Pan up',
        panDown: 'Pan down',
        panLeft: 'Pan left',
        panRight: 'Pan right',
        empty: 'No relationships',
        summary: '{nodeCount} nodes, {edgeCount} directed relationships.',
        relationship: '{sourceLabel} to {targetLabel}',
        none: 'none',
        selected: 'Selected: {label}.',
        activated: 'Activated: {label}.'
      }
    },
    common: {
      backToShowcase: '← Back to showcase',
      backToNews: '← Back to news',
      backToCatalog: 'Back to catalog',
      home: 'Home',
      breadcrumb: 'Breadcrumb',
      socialLinks: 'Social links',
      siteNav: 'Site menu',
      viewAllCollections: 'View all collections',
      viewAllItems: 'View all {itemPlural}',
      readMore: 'Read more',
      allNews: 'All news'
    },
    home: {
      showcase: {
        title: 'Built with Atelier-Kit',
        ombreDescription: 'The narrative universe of the Chronicles of the Gentleman of Shadows.',
        universiDescription: 'An editorial project dedicated to stories and narrative universes.',
        clubDescription: 'A showcase of satirical fiction and tales of the absurd.'
      },
      collectionsEyebrow: 'Collections',
      collectionsTitle: 'Collections',
      catalogEyebrow: 'Catalog',
      demo: {
        eyebrow: 'Interactive demo',
        title: 'Try Atelier-Kit Studio',
        intro:
          'Open a temporary, limited Studio session and edit the social links used by this Demo showcase.',
        action: 'Try Studio',
        note:
          'The Demo is isolated from Atelier-Kit and private Hosted Studio projects. Guest sessions are temporary.'
      }
    },
    about: {
      pageTitle: 'About',
      metaDescription: 'Story and background from {siteName}.',
      eyebrow: 'About'
    },
    faq: {
      navLabel: 'FAQ',
      pageTitle: 'Frequently asked questions',
      metaDescription: 'Answers to common questions from {siteName}.',
      eyebrow: 'FAQ',
      title: 'Frequently asked questions',
      intro: 'Practical answers to common questions.',
      empty: 'No frequently asked questions are available yet.'
    },
    collections: {
      pageTitle: 'Collections',
      metaDescription: 'Curated collections from {siteName}.',
      eyebrow: 'Collections',
      title: 'Collections',
      intro: 'Groups of {itemPlural} selected by theme or series.',
      empty: 'No collections yet.',
      collectionEyebrow: 'Collection',
      selectedItemsEyebrow: 'Selected {itemPlural}'
    },
    catalog: {
      collections: 'Collections',
      latestNews: 'Latest news',
      sidebarAriaLabel: 'Catalog sidebar'
    },
    catalogListing: {
      metaDescription: 'All {itemPlural} from {siteName}.',
      intro: 'Browse every {itemPlural} in the showcase.',
      empty: 'No catalog items yet.'
    },
    layout: {
      blocks: {
        about: 'About',
        news: 'News',
        collections: 'Collections',
        catalog: 'Catalogue'
      }
    },
    news: {
      pageTitle: 'News',
      metaDescription: 'News and updates from {siteName}.',
      title: 'News',
      empty: 'No news posts yet.'
    },
    relationships: {
      navLabel: 'Relationships',
      pageTitle: 'Relationship overview',
      metaDescription: 'Directed relationships between catalog items from {siteName}.',
      eyebrow: 'Connections',
      title: 'Relationship overview',
      intro: 'Explore the directed connections declared by the catalog. Select any node to open its detail page.',
      ariaLabel: 'Catalog relationship graph',
      empty: 'No catalog relationships are available yet.'
    },
    search: {
      label: 'Search',
      placeholder: 'Search items and news…',
      resultsLabel: 'Search results',
      noResults: 'No matches for "{query}".',
      resultTypeItem: 'Item',
      resultTypeNews: 'News'
    },
    item: {
      visitorBriefEyebrow: 'Visitor Brief',
      talkAboutTitle: 'Talk about this entity',
      talkAboutIntro:
        'Choose a few preferences below. Atelier-Kit will assemble a message you can copy or send by email or WhatsApp.',
      details: 'Details',
      synopsisReadMore: 'Read more',
      synopsisShowLess: 'Show less',
      pageNavAriaLabel: 'Item navigation',
      previousItem: '← Previous',
      previousItemAria: 'Go to {title}',
      nextItem: 'Next →',
      nextItemAria: 'Go to {title}',
      relatedTitle: 'Related {itemPlural}',
      material: 'Material',
      dimensions: 'Dimensions',
      availability: 'Availability'
    },
    imageLightbox: {
      dialogLabel: 'Enlarged image',
      enlarge: 'View larger image: {title}',
      fitLegend: 'Image fit',
      fitCover: 'Cover',
      fitContain: 'Fit',
      fitNatural: '1:1',
      galleryNavigation: 'Image navigation',
      previous: 'Previous',
      next: 'Next',
      close: 'Close'
    },
    visitorBrief: {
      contactEyebrow: 'Contact without a form',
      heading: 'Write with a ready message',
      intro:
        'Choose Signal Cloud answers above, then copy this brief or open email / WhatsApp with the text already prepared.',
      emptyState: 'Select one or more Signal Cloud answers above to make this brief more useful.',
      actionsAriaLabel: 'Visitor Brief actions',
      copyButton: 'Copy visitor brief',
      emailDefault: 'Email this brief',
      whatsappDefault: 'WhatsApp this brief',
      copySuccess: 'Visitor brief copied.',
      copyAndOpenInstagram: 'Copy and open Instagram',
      copyAndOpenFacebook: 'Copy and open Facebook',
      copyAndOpenSuccess: 'Message copied: paste it into the conversation.',
      copyError: 'Could not copy automatically. Select and copy the brief manually.',
      popupError: 'Message copied, but the profile could not be opened. Open it manually and paste the message.',
      interestLine: 'I am interested in "{title}".',
      impressionsHeading: 'My impressions:',
      noSelections: 'My impressions: no Signal Cloud selections yet.',
      itemPageLine: 'Item page: {url}',
      emailSubjectPrefix: 'Interest in'
    },
    signalCloud: {
      defaultHint:
        'Single choice. Pick one option; choosing another replaces the previous local selection.',
      selected: 'Selected: {label}',
      noSelection: 'No option selected yet.',
      chooseOption: 'Choose {label}'
    },
    error: {
      itemNotFoundTitle: 'Item not found',
      itemNotFoundBody:
        'The requested catalog item does not exist. It may have been removed or the link is no longer valid.',
      itemNotFoundId: 'Requested: {id}',
      pageNotFoundTitle: 'Page not found',
      pageNotFoundBody: 'The page you are looking for does not exist or is no longer available.',
      backToHome: 'Back to home',
      backToStudio: 'Back to Studio',
      genericTitle: 'Something went wrong',
      unexpectedError: 'Unexpected error.'
    },
    social: {
      instagram: 'Instagram',
      facebook: 'Facebook',
      x: 'X (Twitter)',
      github: 'Support on GitHub Sponsors'
    }
  }
};
