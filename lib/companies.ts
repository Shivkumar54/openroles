import type { Company } from "./types";

/**
 * Companies checked on every search. To add one, open any job on its careers page and look at the link:
 *
 *   Job link looks like                                      ->  entry
 *   boards.greenhouse.io/acme/...  or job-boards.greenhouse.io/acme/...  { name: "Acme", ats: "greenhouse", slug: "acme" }
 *   jobs.lever.co/acme/...                                   ->  { name: "Acme", ats: "lever", slug: "acme" }
 *   jobs.ashbyhq.com/acme/...                                ->  { name: "Acme", ats: "ashby", slug: "acme" }
 *   acme.wd5.myworkdayjobs.com/en-US/Careers/...             ->  { name: "Acme", ats: "workday", slug: "acme.wd5/Careers" }
 *   jobs.smartrecruiters.com/Acme/...                        ->  { name: "Acme", ats: "smartrecruiters", slug: "Acme" }   (keep the capitals)
 *   apply.workable.com/acme/...                              ->  { name: "Acme", ats: "workable", slug: "acme" }
 *   acme.recruitee.com/o/...                                 ->  { name: "Acme", ats: "recruitee", slug: "acme" }
 *
 * `ats: "auto"` tries Greenhouse, then Lever, then Ashby (remembered for 24h). Pinning the real board is faster.
 * After editing, run `npm run verify-companies` to check every entry, then push to GitHub (Vercel redeploys).
 * Careers sites on other systems (company-built portals, SuccessFactors, Oracle, iCIMS, Eightfold...) can't be added.
 */

export const COMPANIES: Company[] = [
  // ---- Add your own companies here (one per line) ----

  // ---- Checked with verify-companies on 20 Oct 2026 ----

  // Ashby
  { name: "1Password", ats: "ashby", slug: "1password" },
  { name: "Airwallex", ats: "ashby", slug: "airwallex" },
  { name: "Amplitude", ats: "ashby", slug: "amplitude" },
  { name: "Atlan", ats: "ashby", slug: "atlan" },
  { name: "Baseten", ats: "ashby", slug: "baseten" },
  { name: "Benchling", ats: "ashby", slug: "benchling" },
  { name: "Browserbase", ats: "ashby", slug: "browserbase" },
  { name: "Clay", ats: "ashby", slug: "claylabs" },
  { name: "ClickUp", ats: "ashby", slug: "clickup" },
  { name: "Cohere", ats: "ashby", slug: "cohere" },
  { name: "Decagon", ats: "ashby", slug: "decagon" },
  { name: "Drata", ats: "ashby", slug: "drata" },
  { name: "ElevenLabs", ats: "ashby", slug: "elevenlabs" },
  { name: "Freshpaint", ats: "ashby", slug: "freshpaint" },
  { name: "Gainsight", ats: "ashby", slug: "gainsight" },
  { name: "Harvey", ats: "ashby", slug: "harvey" },
  { name: "Hightouch", ats: "ashby", slug: "hightouch" },
  { name: "Kong", ats: "ashby", slug: "kong" },
  { name: "LangChain", ats: "ashby", slug: "langchain" },
  { name: "Linear", ats: "ashby", slug: "linear" },
  { name: "Lovable", ats: "ashby", slug: "lovable" },
  { name: "Miro", ats: "ashby", slug: "miro" },
  { name: "Modal", ats: "ashby", slug: "modal" },
  { name: "Mux", ats: "ashby", slug: "mux" },
  { name: "n8n", ats: "ashby", slug: "n8n" },
  { name: "Navi", ats: "ashby", slug: "navi" },
  { name: "Notion", ats: "ashby", slug: "notion" },
  { name: "OpenAI", ats: "ashby", slug: "openai" },
  { name: "Perplexity", ats: "ashby", slug: "perplexity" },
  { name: "Pinecone", ats: "ashby", slug: "pinecone" },
  { name: "Plaid", ats: "ashby", slug: "plaid" },
  { name: "PostHog", ats: "ashby", slug: "posthog" },
  { name: "Quora", ats: "ashby", slug: "quora" },
  { name: "Ramp", ats: "ashby", slug: "ramp" },
  { name: "Redis", ats: "ashby", slug: "redis" },
  { name: "Render", ats: "ashby", slug: "render" },
  { name: "Replit", ats: "ashby", slug: "replit" },
  { name: "Resend", ats: "ashby", slug: "resend" },
  { name: "Sanity", ats: "ashby", slug: "sanity" },
  { name: "Sarvam AI", ats: "ashby", slug: "sarvam" },
  { name: "Sentry", ats: "ashby", slug: "sentry" },
  { name: "Sierra", ats: "ashby", slug: "sierra" },
  { name: "Snowflake", ats: "ashby", slug: "snowflake" },
  { name: "Snyk", ats: "ashby", slug: "snyk" },
  { name: "Supabase", ats: "ashby", slug: "supabase" },
  { name: "Synthesia", ats: "ashby", slug: "synthesia" },
  { name: "Tekion", ats: "ashby", slug: "tekion" },
  { name: "Temporal", ats: "ashby", slug: "temporal" },
  { name: "UiPath", ats: "ashby", slug: "uipath" },
  { name: "Vanta", ats: "ashby", slug: "vanta" },
  { name: "Weaviate", ats: "ashby", slug: "weaviate" },
  { name: "Writer", ats: "ashby", slug: "writer" },
  { name: "Zapier", ats: "ashby", slug: "zapier" },

  // Greenhouse
  { name: "Abnormal Security", ats: "greenhouse", slug: "abnormalsecurity" },
  { name: "Affirm", ats: "greenhouse", slug: "affirm" },
  { name: "Airbnb", ats: "greenhouse", slug: "airbnb" },
  { name: "Airtable", ats: "greenhouse", slug: "airtable" },
  { name: "Algolia", ats: "greenhouse", slug: "algolia" },
  { name: "Anthropic", ats: "greenhouse", slug: "anthropic" },
  { name: "Asana", ats: "greenhouse", slug: "asana" },
  { name: "Attentive", ats: "greenhouse", slug: "attentive" },
  { name: "Box", ats: "greenhouse", slug: "boxinc" },
  { name: "Braze", ats: "greenhouse", slug: "braze" },
  { name: "Brex", ats: "greenhouse", slug: "brex" },
  { name: "Buildkite", ats: "greenhouse", slug: "buildkite" },
  { name: "Calendly", ats: "greenhouse", slug: "calendly" },
  { name: "Carta", ats: "greenhouse", slug: "carta" },
  { name: "Celigo", ats: "greenhouse", slug: "celigo" },
  { name: "Celonis", ats: "greenhouse", slug: "celonis" },
  { name: "Chime", ats: "greenhouse", slug: "chime" },
  { name: "CircleCI", ats: "greenhouse", slug: "circleci" },
  { name: "Cloudflare", ats: "greenhouse", slug: "cloudflare" },
  { name: "Cockroach Labs", ats: "greenhouse", slug: "cockroachlabs" },
  { name: "Coinbase", ats: "greenhouse", slug: "coinbase" },
  { name: "Commvault", ats: "greenhouse", slug: "commvault" },
  { name: "Contentful", ats: "greenhouse", slug: "contentful" },
  { name: "Coursera", ats: "greenhouse", slug: "coursera" },
  { name: "Databricks", ats: "greenhouse", slug: "databricks" },
  { name: "Datadog", ats: "greenhouse", slug: "datadog" },
  { name: "DevRev", ats: "greenhouse", slug: "devrev" },
  { name: "Discord", ats: "greenhouse", slug: "discord" },
  { name: "DoorDash", ats: "greenhouse", slug: "doordashusa" },
  { name: "Dropbox", ats: "greenhouse", slug: "dropbox" },
  { name: "Druva", ats: "greenhouse", slug: "druva" },
  { name: "Duolingo", ats: "greenhouse", slug: "duolingo" },
  { name: "Elastic", ats: "greenhouse", slug: "elastic" },
  { name: "Faire", ats: "greenhouse", slug: "faire" },
  { name: "Figma", ats: "greenhouse", slug: "figma" },
  { name: "Fivetran", ats: "greenhouse", slug: "fivetran" },
  { name: "Flexport", ats: "greenhouse", slug: "flexport" },
  { name: "Gemini", ats: "greenhouse", slug: "gemini" },
  { name: "GitLab", ats: "greenhouse", slug: "gitlab" },
  { name: "Glean", ats: "greenhouse", slug: "gleanwork" },
  { name: "Grafana Labs", ats: "greenhouse", slug: "grafanalabs" },
  { name: "Groww", ats: "greenhouse", slug: "groww" },
  { name: "Gusto", ats: "greenhouse", slug: "gusto" },
  { name: "HackerRank", ats: "greenhouse", slug: "hackerrank" },
  { name: "HighRadius", ats: "greenhouse", slug: "highradius" },
  { name: "InMobi", ats: "greenhouse", slug: "inmobi" },
  { name: "Instacart", ats: "greenhouse", slug: "instacart" },
  { name: "Intercom", ats: "greenhouse", slug: "intercom" },
  { name: "JFrog", ats: "greenhouse", slug: "jfrog" },
  { name: "Klaviyo", ats: "greenhouse", slug: "klaviyo" },
  { name: "Lattice", ats: "greenhouse", slug: "lattice" },
  { name: "LaunchDarkly", ats: "greenhouse", slug: "launchdarkly" },
  { name: "Lyft", ats: "greenhouse", slug: "lyft" },
  { name: "Mercury", ats: "greenhouse", slug: "mercury" },
  { name: "Mixpanel", ats: "greenhouse", slug: "mixpanel" },
  { name: "MongoDB", ats: "greenhouse", slug: "mongodb" },
  { name: "Netlify", ats: "greenhouse", slug: "netlify" },
  { name: "New Relic", ats: "greenhouse", slug: "newrelic" },
  { name: "Nextdoor", ats: "greenhouse", slug: "nextdoor" },
  { name: "Observe.AI", ats: "greenhouse", slug: "observeai" },
  { name: "Okta", ats: "greenhouse", slug: "okta" },
  { name: "PagerDuty", ats: "greenhouse", slug: "pagerduty" },
  { name: "Pendo", ats: "greenhouse", slug: "pendo" },
  { name: "Pinterest", ats: "greenhouse", slug: "pinterest" },
  { name: "PlanetScale", ats: "greenhouse", slug: "planetscale" },
  { name: "Porter", ats: "greenhouse", slug: "porter" },
  { name: "Postscript", ats: "greenhouse", slug: "postscript" },
  {
    name: "Razorpay",
    ats: "greenhouse",
    slug: "razorpaysoftwareprivatelimited",
  },
  { name: "Reddit", ats: "greenhouse", slug: "reddit" },
  { name: "Robinhood", ats: "greenhouse", slug: "robinhood" },
  { name: "Roblox", ats: "greenhouse", slug: "roblox" },
  { name: "Rubrik", ats: "greenhouse", slug: "rubrik" },
  { name: "Samsara", ats: "greenhouse", slug: "samsara" },
  { name: "Scale AI", ats: "greenhouse", slug: "scaleai" },
  { name: "Sigma Computing", ats: "greenhouse", slug: "sigmacomputing" },
  { name: "Sigmoid", ats: "greenhouse", slug: "sigmoid" },
  { name: "Squarespace", ats: "greenhouse", slug: "squarespace" },
  { name: "Stripe", ats: "greenhouse", slug: "stripe" },
  { name: "Sumo Logic", ats: "greenhouse", slug: "sumologic" },
  { name: "Tailscale", ats: "greenhouse", slug: "tailscale" },
  { name: "Tanium", ats: "greenhouse", slug: "tanium" },
  { name: "Toast", ats: "greenhouse", slug: "toast" },
  { name: "Together AI", ats: "greenhouse", slug: "togetherai" },
  { name: "Twilio", ats: "greenhouse", slug: "twilio" },
  { name: "Typeform", ats: "greenhouse", slug: "typeform" },
  { name: "Vercel", ats: "greenhouse", slug: "vercel" },
  { name: "Verkada", ats: "greenhouse", slug: "verkada" },
  { name: "Wise", ats: "greenhouse", slug: "wise" },
  { name: "Wiz", ats: "greenhouse", slug: "wizinc" },
  { name: "Workato", ats: "greenhouse", slug: "workato" },
  { name: "Zeta Global", ats: "greenhouse", slug: "zetaglobal" },
  { name: "Zinnia", ats: "greenhouse", slug: "zinnia" },
  { name: "Zscaler", ats: "greenhouse", slug: "zscaler" },
  { name: "Zuora", ats: "greenhouse", slug: "zuora" },

  // Lever
  { name: "Contentsquare", ats: "lever", slug: "contentsquare" },
  { name: "CRED", ats: "lever", slug: "cred" },
  { name: "FamPay", ats: "lever", slug: "fampay" },
  { name: "Fi", ats: "lever", slug: "fi" },
  { name: "Hevo Data", ats: "lever", slug: "hevodata" },
  { name: "Meesho", ats: "lever", slug: "meesho" },
  { name: "Mindtickle", ats: "lever", slug: "mindtickle" },
  { name: "Neon", ats: "lever", slug: "neon" },
  { name: "Nium", ats: "lever", slug: "nium" },
  { name: "Palantir", ats: "lever", slug: "palantir" },
  { name: "Paytm", ats: "lever", slug: "paytm" },
  { name: "Spotify", ats: "lever", slug: "spotify" },
  { name: "WalkMe", ats: "lever", slug: "walkme" },
  { name: "Zeta (fintech)", ats: "lever", slug: "zeta" },

  // SmartRecruiters (searched by role)
  { name: "Bosch", ats: "smartrecruiters", slug: "BoschGroup" },
  { name: "Experian", ats: "smartrecruiters", slug: "Experian" },
  { name: "Freshworks", ats: "smartrecruiters", slug: "Freshworks" },
  { name: "Sixt", ats: "smartrecruiters", slug: "Sixt" },
  { name: "Ubisoft", ats: "smartrecruiters", slug: "Ubisoft2" },

  // Workday (searched by role)
  { name: "Adobe", ats: "workday", slug: "adobe.wd5/external_experienced" },
  { name: "Autodesk", ats: "workday", slug: "autodesk.wd1/Ext" },
  {
    name: "Bristol Myers Squibb",
    ats: "workday",
    slug: "bristolmyerssquibb.wd5/BMS",
  },
  { name: "Broadcom", ats: "workday", slug: "broadcom.wd1/External_Career" },
  { name: "Cisco", ats: "workday", slug: "cisco.wd5/Cisco_Careers" },
  { name: "Expedia", ats: "workday", slug: "expedia.wd108/search" },
  { name: "Gartner", ats: "workday", slug: "gartner.wd5/EXT" },
  { name: "HP", ats: "workday", slug: "hp.wd5/ExternalCareerSite" },
  { name: "HPE", ats: "workday", slug: "hpe.wd5/Jobsathpe" },
  { name: "Intel", ats: "workday", slug: "intel.wd1/External" },
  { name: "Lowe's India", ats: "workday", slug: "lowes.wd5/LWS_External_CS" },
  {
    name: "Mastercard",
    ats: "workday",
    slug: "mastercard.wd1/CorporateCareers",
  },
  { name: "Micron", ats: "workday", slug: "micron.wd1/External" },
  { name: "Morgan Stanley", ats: "workday", slug: "ms.wd5/External" },
  {
    name: "NVIDIA",
    ats: "workday",
    slug: "nvidia.wd5/NVIDIAExternalCareerSite",
  },
  { name: "Philips", ats: "workday", slug: "philips.wd3/jobs-and-careers" },
  { name: "Red Hat", ats: "workday", slug: "redhat.wd5/jobs" },
  {
    name: "Salesforce",
    ats: "workday",
    slug: "salesforce.wd12/External_Career_Site",
  },
  { name: "Target", ats: "workday", slug: "target.wd5/targetcareers" },
  {
    name: "Thomson Reuters",
    ats: "workday",
    slug: "thomsonreuters.wd5/External_Career_Site",
  },
  { name: "Workday", ats: "workday", slug: "workday.wd5/Workday" },

  { name: "Webflow", ats: "ashby", slug: "webflow" },

  // Rate-limited during the check (HTTP 429); usually fine on a normal search
  {
    name: "Accenture",
    ats: "workday",
    slug: "accenture.wd103/AccentureCareers",
  },
];

/*
 * Not added: these didn't resolve. Open a job on their careers page, check the link against the table
 * at the top of this file, and add the right entry above if it's on a supported board.
 *
 * No open jobs on any supported board when checked (may use another system now):
 *   Clari, Confluent, Deel, DocuSign, Highspot, Kraken, Loom, Mistral AI, Plivo, Raycast, Scaler,
 *   Visa (SmartRecruiters), Publicis Sapient (SmartRecruiters), PayPal (Workday)
 *
 * Wrong Workday address (HTTP 422) or too large to read:
 *   AMD (amd.wd1/External)
 *   Anduril (andurilindustries)
 *   Aptean (aptean.wd1/Careers)
 *   Chubb (chubb.wd1/careers)
 *   Dell Technologies (dell.wd1/External)
 *   Janes (janes.wd3/Janes)
 *   Kotak Mahindra (kotak.wd3/External)
 *   Optum (uhg.wd1/External)
 *   Qualcomm (qualcomm.wd5/External)
 *   Walmart Global Tech (walmart.wd5/WalmartExternal)
 *
 * Not on Greenhouse, Lever or Ashby under this name (likely their own portal or another system):
 *   Acko, Amagi, Anysphere (Cursor), Appsmith, Arctic Wolf, Ather Energy, Atlassian, Automation Anywhere
 *   BharatPe, Blinkit, boAt, BrowserStack, Canva, Capillary, Cars24, Cashfree
 *   Chainalysis, Chargebee, Checkout.com, CleverTap, Cohesity, Couchbase, Cult.fit, Darwinbox
 *   Delhivery, Digit Insurance, Dream11, Dunzo, Dynatrace, Easebuzz, Eruditus, Eventbrite
 *   Exotel, Fireworks AI, Fractal Analytics, GoKwik, Gong, Grammarly, Grubhub, Gupshup
 *   Haptik, Harness, HashiCorp, Hasura, HealthifyMe, Hebbia, HubSpot, Hugging Face
 *   Icertis, Increff, Infra.Market, Innovaccer, Jar, Jupiter, Juspay, Khatabook
 *   Kissflow, Lacework, LambdaTest, LeadSquared, Leap Finance, Lenskart, Licious, Locus
 *   MobiKwik, MoEngage, Moglix, Moveworks, MPL, Mu Sigma, Myntra, Nector
 *   Netcore Cloud, Nference, Ninjacart, Nutanix, Nykaa, OfBusiness, OkCredit, Ola
 *   Ola Electric, OneCard, Perfios, PharmEasy, PhonePe, Physics Wallah, Pine Labs, PolicyBazaar
 *   Postman, Practo, Pristyn Care, Qure.ai, Rapido, Retool, Revolut
 *   Rippling, Rocketlane, Runway, Seismic, ServiceNow, Setu, ShareChat, Shiprocket
 *   Signzy, Simplilearn, Slice, Smallcase, Spinny, Sprinklr, Sprinto, Spyne
 *   Swiggy, Tata 1mg, Thoughtspot, Tiger Analytics, Uber, Udaan, Unacademy, Uni Cards
 *   Uniphore, Unity, upGrad, Urban Company, Weights & Biases, Whatfix, Wingify (VWO), Yellow.ai
 *   Zendesk, Zepto, Zerodha, Zetwerk, Zomato, Zoom
 */
