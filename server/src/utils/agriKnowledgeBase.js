import { Listing, ReferencePrice } from '../models/index.js';
import { memoryStore } from './memoryStore.js';
import { isDBConnected } from '../config/db.js';
import https from 'https';

/**
 * AgriCycle Platform Knowledge & Government Agricultural Schemes Knowledge Base
 */

export const GOVERNMENT_AGRI_SCHEMES = [
  {
    name: 'PM-KUSUM (Pradhan Mantri Kisan Urja Suraksha evam Utthaan Mahabhiyan)',
    nodalMinistry: 'Ministry of New and Renewable Energy (MNRE), Govt. of India',
    components: [
      'Component A: 10,000 MW of Decentralized Ground-mounted Grid-connected Solar / Renewable energy power plants on rural/agricultural lands.',
      'Component B: Installation of standalone solar agriculture pumps with up to 60% capital subsidy (30% Central + 30% State).',
      'Component C: Solarisation of grid-connected agriculture pumps and feeder-level solarisation.'
    ],
    applicationUrl: 'https://pmkusum.mnre.gov.in',
    relevance: 'Biomass and solar power integration for farmers and farmer producer organizations (FPOs).'
  },
  {
    name: 'SMAM (Sub-Mission on Agricultural Mechanization) - Crop Residue Machinery Subsidy',
    nodalMinistry: 'Ministry of Agriculture & Farmers Welfare, Govt. of India',
    components: [
      'Provides 50% to 80% subsidy for crop residue management machinery (Super Straw Management System - Super SMS, Happy Seeder, Straw Balers, Paddy Straw Choppers, Rakes, Mulchers).',
      'Establishment of Custom Hiring Centres (CHCs) for crop residue management machinery with 80% project financial assistance.'
    ],
    applicationUrl: 'https://agrimachinery.nic.in',
    relevance: 'Enables farmers to harvest and bale straw without burning.'
  },
  {
    name: 'SATAT (Sustainable Alternative Towards Affordable Transportation)',
    nodalMinistry: 'Ministry of Petroleum and Natural Gas (MoPNG), Govt. of India',
    components: [
      'Incentivizes commercial production of Compressed Bio-Gas (CBG) from crop residues (paddy straw, bagasse), cattle dung, and municipal organic waste.',
      'Guaranteed offtake agreement by public oil marketing companies (IOCL, HPCL, BPCL) with indexed procurement pricing.',
      'Encourages Bio-CNG plants and Fermented Organic Manure (FOM) co-production.'
    ],
    applicationUrl: 'https://satat.co.in',
    relevance: 'Transforms agricultural crop residues into transport fuel and organic bio-fertilizer.'
  },
  {
    name: 'PM-PRANAM (Promotion of Alternate Nutrients for Agriculture Management Yojana)',
    nodalMinistry: 'Department of Fertilizers, Govt. of India',
    components: [
      'Provides grants to states to encourage balanced chemical fertilizer use and adoption of natural farming, compost, and bio-fertilizers derived from agricultural biomass.'
    ],
    applicationUrl: 'https://fert.nic.in',
    relevance: 'Direct promotion of compost, vermicompost, and organic residue recycling.'
  },
  {
    name: 'Karnataka Krishi Yantra Dhare (Custom Hiring Service Centres)',
    nodalMinistry: 'Department of Agriculture, Govt. of Karnataka',
    components: [
      'CHCs established across hoblis and taluks in Karnataka (Mandya, Udupi, Mysuru, Shivamogga, Belagavi, etc.) providing affordable hourly rental rates for tractors, balers, rotavators, and harvesters.',
      'Helps small and marginal farmers harvest and manage crop residue economically.'
    ],
    applicationUrl: 'https://raitamitra.karnataka.gov.in',
    relevance: 'Karnataka state-specific agricultural machinery rental and residue handling.'
  }
];

/**
 * Searches Wikipedia API for real-time encyclopedia facts
 */
export async function searchWikipedia(query) {
  return new Promise((resolve) => {
    const encoded = encodeURIComponent(query.trim());
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&format=json`;

    const req = https.get(url, { headers: { 'User-Agent': 'AgriCycleBot/2.0 (contact@agricycle.in)' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          const results = json.query?.search || [];
          if (results.length > 0) {
            const top = results.slice(0, 2).map(r => ({
              title: r.title,
              snippet: r.snippet.replace(/<[^>]+>/g, '').trim(),
              url: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/\s+/g, '_'))}`
            }));
            resolve(top);
          } else {
            resolve([]);
          }
        } catch (_) {
          resolve([]);
        }
      });
    });

    req.on('error', () => resolve([]));
    req.setTimeout(4000, () => {
      req.destroy();
      resolve([]);
    });
  });
}

/**
 * Extracts marketplace search intent and filter parameters from user inquiries
 */
export function extractMarketplaceQueryIntent(message = '') {
  const lower = (message || '').toLowerCase().trim();

  // Purely educational or conversational patterns that shouldn't trigger marketplace listing search unless asking for available listings or to buy
  const isPurelyEducational = /^(how (to|do i|can i make|can i use|should i)|what (are the (uses|benefits|properties)|is the (c:n|carbon to nitrogen|calorific|moisture)|is used for)|explain|tell me about (the|how)|write (a|an|code|python|essay)|calculate)\b/i.test(lower) &&
    !lower.includes('available') && !lower.includes('listing') && !lower.includes('buy') && !lower.includes('for sale') && !lower.includes('where can i get') && !lower.includes('where to buy');

  if (isPurelyEducational) {
    return { isMarketplaceQuery: false };
  }

  const marketplaceKeywords = [
    'available', 'listing', 'listings', 'marketplace', 'market',
    'buy', 'purchase', 'browse', 'for sale', 'in stock', 'in inventory',
    'who is selling', 'can i buy', 'where to buy', 'where can i get', 'find listings', 'find waste',
    'show waste', 'show listings', 'any waste', 'giveaway', 'free waste',
    'any listings', 'any straw', 'any husk', 'any bagasse', 'any residue',
    'what waste is available', 'what is available', 'agricultural waste available'
  ];

  const hasMarketplaceKeyword = marketplaceKeywords.some(term => lower.includes(term));
  const isDirectInventoryInquiry = /^(do you have|is there (any|a)|are there (any|some)|show me|find me|what (agricultural )?(waste|residue|listings) (is|are) (there|available)|what (is|do you have) available|what can i buy)\b/i.test(lower);

  const isMarketplaceQuery = hasMarketplaceKeyword || isDirectInventoryInquiry;

  if (!isMarketplaceQuery) {
    return { isMarketplaceQuery: false };
  }

  // Material extraction
  let material = null;
  if (lower.includes('rice husk') || lower.includes('paddy husk')) {
    material = 'Rice Husk';
  } else if (lower.includes('paddy straw') || lower.includes('rice straw') || lower.includes('paddy') || (lower.includes('straw') && !lower.includes('wheat'))) {
    material = 'Paddy Straw';
  } else if (lower.includes('coconut husk') || lower.includes('coconut') || lower.includes('coir')) {
    material = 'Coconut Husk';
  } else if (lower.includes('sugarcane bagasse') || lower.includes('bagasse') || lower.includes('sugarcane')) {
    material = 'Sugarcane Bagasse';
  } else if (lower.includes('areca leaf') || lower.includes('areca')) {
    material = 'Areca Leaf';
  } else if (lower.includes('cotton stalk') || lower.includes('cotton')) {
    material = 'Cotton Stalk';
  } else if (lower.includes('corn stover') || lower.includes('corn stalk') || lower.includes('corn cob') || lower.includes('maize')) {
    material = 'Corn Stover';
  } else if (lower.includes('wheat straw') || lower.includes('wheat')) {
    material = 'Wheat Straw';
  } else if (lower.includes('banana')) {
    material = 'Banana Waste';
  } else if (lower.includes('groundnut') || lower.includes('peanut')) {
    material = 'Groundnut Shells';
  } else if (!material) {
    // Dynamic extraction for unlisted / specific user-requested materials
    const forMatch = lower.match(/(?:listings?\s+for|listings?\s+of|buy|purchase|have\s+any|is\s+there\s+any|search\s+for)\s+([a-z0-9\s\-]+?)(?:\s+(?:that|in|under|available|near|at|\$|₹|for|with)|[?.!]|$)/i);
    if (forMatch && forMatch[1]) {
      const candidate = forMatch[1].trim();
      const genericStopWords = ['agricultural waste', 'waste', 'all', 'residue', 'crop residue', 'materials', 'listings', 'free', 'giveaway'];
      if (!genericStopWords.includes(candidate) && candidate.length > 2) {
        material = candidate;
      }
    }
  }

  // Location extraction
  let location = null;
  const knownLocations = [
    'mandya', 'udupi', 'belagavi', 'belgaum', 'sirsi', 'dharwad',
    'bangalore', 'bengaluru', 'mysore', 'mysuru', 'shivamogga', 'shimoga',
    'mangaluru', 'mangalore', 'tumkur', 'tumakuru', 'hassan', 'kolar',
    'hubli', 'davangere', 'ballari', 'bellary', 'bijapur', 'vijayapura',
    'gulbarga', 'kalaburagi', 'karnataka'
  ];

  for (const loc of knownLocations) {
    if (new RegExp(`\\b${loc}\\b`, 'i').test(lower)) {
      if (loc === 'belgaum') location = 'Belagavi';
      else if (loc === 'bengaluru') location = 'Bangalore';
      else if (loc === 'mysuru') location = 'Mysore';
      else if (loc === 'shivamogga') location = 'Shimoga';
      else if (loc === 'mangaluru') location = 'Mangalore';
      else if (loc === 'tumakuru') location = 'Tumkur';
      else location = loc.charAt(0).toUpperCase() + loc.slice(1);
      break;
    }
  }

  // Price filters
  let maxPrice = null;
  let minPrice = null;
  let isFree = false;

  if (lower.includes('free') || lower.includes('giveaway') || lower.includes('zero cost') || lower.includes('0 cost')) {
    isFree = true;
    maxPrice = 0;
  } else {
    const underMatch = lower.match(/(?:under|below|less than|maximum|up to|within)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/i);
    if (underMatch) {
      maxPrice = parseFloat(underMatch[1]);
    }
    const aboveMatch = lower.match(/(?:above|more than|at least|minimum)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/i);
    if (aboveMatch) {
      minPrice = parseFloat(aboveMatch[1]);
    }
    const rangeMatch = lower.match(/(?:between|from)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:to|and|-)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/i);
    if (rangeMatch) {
      minPrice = parseFloat(rangeMatch[1]);
      maxPrice = parseFloat(rangeMatch[2]);
    }
  }

  // Quantity filters
  let minQuantity = null;
  const qtyMatch = lower.match(/(?:at least|minimum|more than|min|above)\s*(\d+(?:,\d+)?)\s*(?:kg|kilos?|tons?)/i);
  if (qtyMatch) {
    let q = parseFloat(qtyMatch[1].replace(/,/g, ''));
    if (lower.includes('ton')) q *= 1000;
    minQuantity = q;
  }

  return {
    isMarketplaceQuery: true,
    material,
    location,
    maxPrice,
    minPrice,
    isFree,
    minQuantity
  };
}

/**
 * Retrieves genuine listings from MongoDB or memoryStore based on extracted filters
 */
export async function fetchMarketplaceListings(filters = {}) {
  let listings = [];

  if (isDBConnected()) {
    try {
      const query = { status: 'available' };

      if (filters.material) {
        const mat = filters.material.toLowerCase();
        if (mat === 'rice husk' || mat === 'paddy husk') {
          query.$or = [
            { wasteType: { $regex: 'husk', $options: 'i' }, title: { $regex: 'rice|paddy', $options: 'i' } },
            { wasteType: { $regex: 'rice husk|paddy husk', $options: 'i' } },
            { title: { $regex: 'rice husk|paddy husk', $options: 'i' } }
          ];
        } else {
          query.$or = [
            { wasteType: { $regex: filters.material, $options: 'i' } },
            { title: { $regex: filters.material, $options: 'i' } }
          ];
        }
      }

      if (filters.location) {
        const locRegex = { $regex: filters.location, $options: 'i' };
        const locFilter = {
          $or: [
            { 'location.address': locRegex },
            { 'location.city': locRegex },
            { 'location.state': locRegex }
          ]
        };
        if (query.$or) {
          query.$and = [{ $or: query.$or }, locFilter];
          delete query.$or;
        } else {
          query.$or = locFilter.$or;
        }
      }

      if (filters.maxPrice !== null && filters.maxPrice !== undefined) {
        query.pricePerKg = query.pricePerKg || {};
        query.pricePerKg.$lte = Number(filters.maxPrice);
      }

      if (filters.minPrice !== null && filters.minPrice !== undefined) {
        query.pricePerKg = query.pricePerKg || {};
        query.pricePerKg.$gte = Number(filters.minPrice);
      }

      if (filters.isFree) {
        query.$or = (query.$or || []).concat([{ isFree: true }, { pricePerKg: 0 }]);
      }

      if (filters.minQuantity !== null && filters.minQuantity !== undefined) {
        query.$or = (query.$or || []).concat([
          { availableQuantityKg: { $gte: Number(filters.minQuantity) } },
          { quantityKg: { $gte: Number(filters.minQuantity) } }
        ]);
      }

      listings = await Listing.find(query)
        .populate('generator', 'name email phone organization')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();
    } catch (dbErr) {
      console.warn('MongoDB query failed, falling back to memoryStore:', dbErr.message);
    }
  }

  if (!listings || listings.length === 0) {
    let mem = (memoryStore.listings || []).filter(l => l.status === 'available');

    if (filters.material) {
      const mat = filters.material.toLowerCase();
      mem = mem.filter(l => {
        const wt = (l.wasteType || '').toLowerCase();
        const ti = (l.title || '').toLowerCase();
        if (mat === 'rice husk' || mat === 'paddy husk') {
          return (wt.includes('husk') || ti.includes('husk')) && (wt.includes('rice') || wt.includes('paddy') || ti.includes('rice') || ti.includes('paddy'));
        }
        if (mat.includes('paddy') || mat.includes('straw')) {
          if (mat.includes('wheat')) {
            return wt.includes('wheat') || ti.includes('wheat');
          }
          return wt.includes('paddy') || wt.includes('straw') || ti.includes('paddy') || ti.includes('straw');
        }
        return wt.includes(mat) || ti.includes(mat);
      });
    }

    if (filters.location) {
      const loc = filters.location.toLowerCase();
      mem = mem.filter(l => {
        const addr = (l.location?.address || '').toLowerCase();
        const city = (l.location?.city || '').toLowerCase();
        const state = (l.location?.state || '').toLowerCase();
        return addr.includes(loc) || city.includes(loc) || state.includes(loc);
      });
    }

    if (filters.maxPrice !== null && filters.maxPrice !== undefined) {
      mem = mem.filter(l => (l.pricePerKg ?? 0) <= filters.maxPrice);
    }

    if (filters.minPrice !== null && filters.minPrice !== undefined) {
      mem = mem.filter(l => (l.pricePerKg ?? 0) >= filters.minPrice);
    }

    if (filters.isFree) {
      mem = mem.filter(l => l.isFree || l.pricePerKg === 0);
    }

    if (filters.minQuantity !== null && filters.minQuantity !== undefined) {
      mem = mem.filter(l => (l.availableQuantityKg || l.quantityKg || 0) >= filters.minQuantity);
    }

    listings = mem.slice(0, 10);
  }

  return listings;
}

/**
 * Returns marketplace query metadata and actual listings
 */
export async function getLiveMarketplaceData(message) {
  const intent = extractMarketplaceQueryIntent(message);
  let listings = [];
  if (intent.isMarketplaceQuery) {
    listings = await fetchMarketplaceListings(intent);
  }
  return { intent, listings };
}

/**
 * Live platform data retriever:
 * Injects genuine database listings or benchmark reference prices into AI context
 */
export async function getLivePlatformContext(message) {
  const lower = (message || '').toLowerCase();
  const contextSections = [];

  const { intent, listings } = await getLiveMarketplaceData(message);

  if (intent.isMarketplaceQuery) {
    if (listings.length === 0) {
      contextSections.push(
        `[MARKETPLACE DATABASE SEARCH RESULT]:\nFilter: ${JSON.stringify(intent)}\nTotal matching active listings found in AgriCycle database: 0\n\nCRITICAL ANTI-FABRICATION DIRECTIVE:\nNo matching active listings exist in the AgriCycle marketplace database for this query.\nYou MUST state: "No matching active listings were found in the AgriCycle marketplace."\nDo NOT invent, fabricate, or simulate any listings or mock records.\nDo NOT output a table with fake or sample listings.\nYou may inform the user which actual materials currently exist in the marketplace (Paddy Straw in Mandya, Coconut Husk in Udupi, Sugarcane Bagasse in Belagavi, Areca Leaf in Sirsi, Cotton Stalk in Dharwad) or guide them on how to post an exchange request or list their own waste on browse.html or list-waste.html.`
      );
    } else {
      const formattedRecords = listings.map((l, idx) => {
        const qty = (l.availableQuantityKg || l.quantityKg || 0).toLocaleString();
        const price = l.isFree || l.pricePerKg === 0 ? 'Free (₹0/kg)' : `₹${Number(l.pricePerKg).toFixed(2)}/kg`;
        const locationStr = `${l.location?.address || 'Karnataka'}${l.location?.state ? ', ' + l.location.state : ''}`;
        const seller = l.generator?.name || 'Verified Farmer';
        const grade = l.qualityGrade || 'Grade A (High)';
        const searchParam = encodeURIComponent(l.wasteType || l.title);
        const linkUrl = `browse.html?search=${searchParam}&id=${l._id}`;
        return `Record ${idx + 1}:
- Listing ID: ${l._id}
- Material: ${l.wasteType || l.title}
- Title: ${l.title}
- Quantity: ${qty} kg
- Price: ${price}
- Quality: ${grade}
- Location: ${locationStr}
- Generator: ${seller}
- Link: [${l.title}](${linkUrl})`;
      }).join('\n\n');

      contextSections.push(
        `[OFFICIAL AGRICYCLE LIVE MARKETPLACE DATABASE RECORDS (GROUND TRUTH)]:
Total active verified listings retrieved from database: ${listings.length}
THE FOLLOWING ARE THE ONLY REAL LISTINGS IN THE DATABASE:
${formattedRecords}

CRITICAL MARKETPLACE TABLE INSTRUCTIONS:
1. You MUST display these real listings in an attractive Markdown table with the exact columns:
| Material | Quantity | Price | Quality | Location | Generator |
2. Every value in the table MUST be verbatim from the records above.
3. In the "Material" column, link the title using markdown: [Title](browse.html?search=...&id=...)
4. Format prices in INR (e.g. ₹1.50/kg or Free).
5. NEVER add fake, hallucinated, or simulated listings. ONLY display the records listed above.
6. You may explain, summarize, or offer agronomic and logistical advice about these specific listings.`
      );
    }
  }

  const needsPricing = lower.includes('price') || lower.includes('rate') || lower.includes('cost') || lower.includes('value') || lower.includes('benchmark');
  if (needsPricing && !intent.isMarketplaceQuery) {
    try {
      let catalog = [];
      if (isDBConnected()) {
        catalog = await ReferencePrice.find({ isActive: true }).lean();
      }
      if (!catalog || catalog.length === 0) {
        catalog = [
          { wasteType: 'Paddy Straw', minPrice: 1.2, maxPrice: 2.0, averagePrice: 1.5, unit: 'kg' },
          { wasteType: 'Wheat Straw', minPrice: 1.0, maxPrice: 1.8, averagePrice: 1.4, unit: 'kg' },
          { wasteType: 'Sugarcane Bagasse', minPrice: 1.8, maxPrice: 2.8, averagePrice: 2.2, unit: 'kg' },
          { wasteType: 'Coconut Husk', minPrice: 0.8, maxPrice: 1.5, averagePrice: 1.1, unit: 'kg' },
          { wasteType: 'Groundnut Shells', minPrice: 2.0, maxPrice: 3.2, averagePrice: 2.6, unit: 'kg' },
          { wasteType: 'Corn Stalks', minPrice: 0.9, maxPrice: 1.6, averagePrice: 1.2, unit: 'kg' }
        ];
      }

      const formattedPrices = catalog.map(p =>
        `• **${p.wasteType}**: ₹${p.minPrice.toFixed(2)} - ₹${p.maxPrice.toFixed(2)} / ${p.unit || 'kg'} (Fair Market Benchmark: ₹${p.averagePrice.toFixed(2)}/${p.unit || 'kg'})`
      ).join('\n');

      contextSections.push(
        `[OFFICIAL AGRICYCLE BENCHMARK PRICING INDEX]:\n${formattedPrices}\n*(Cite these benchmark rates as official AgriCycle market ranges)*`
      );
    } catch (_) {}
  }

  // Check for government schemes / subsidies / legal regulations
  const needsGovtSchemes = lower.includes('scheme') || lower.includes('subsidy') || lower.includes('subsidies') ||
    lower.includes('government') || lower.includes('yojana') || lower.includes('kusum') || lower.includes('smam') ||
    lower.includes('satat') || lower.includes('pranam') || lower.includes('stubble burning') || lower.includes('fine') || lower.includes('law');

  if (needsGovtSchemes) {
    const schemeSummaries = GOVERNMENT_AGRI_SCHEMES.map(s =>
      `• **${s.name}** (${s.nodalMinistry}):\n  - ${s.components.join('\n  - ')}\n  - Official portal: ${s.applicationUrl}`
    ).join('\n\n');

    contextSections.push(
      `[VERIFIED GOVERNMENT AGRICULTURAL SCHEMES & SUBSIDIES (INDIA / KARNATAKA)]:\n${schemeSummaries}\n*(Cite these government programs accurately with their respective ministries and official links)*`
    );
  }

  return contextSections.join('\n\n');
}

export default {
  GOVERNMENT_AGRI_SCHEMES,
  searchWikipedia,
  extractMarketplaceQueryIntent,
  fetchMarketplaceListings,
  getLiveMarketplaceData,
  getLivePlatformContext
};
