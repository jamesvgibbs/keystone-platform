import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { onboardingStepValidator } from "./lib/onboarding";

export default defineSchema({
  membershipEvents: defineTable({
    clerkOrgId: v.string(), clerkUserId: v.string(), timestamp: v.number(), accessRank: v.number(),
  }).index("by_membership", ["clerkOrgId", "clerkUserId"]),
  webhookReceipts: defineTable({ provider: v.string(), eventId: v.string(), createdAt: v.number() })
    .index("by_provider_and_eventId", ["provider", "eventId"]),
  // ─── Organizations (tenants) ───────────────────────────────────────
  organizations: defineTable({
    clerkOrgId: v.string(),
    name: v.string(),
    ownerId: v.string(), // Clerk user ID of the org owner
    tier: v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")),
    status: v.union(
      v.literal("trialing"),
      v.literal("active"),
      v.literal("past_due"),
      v.literal("canceled")
    ),
    subdomain: v.string(),
    customDomain: v.optional(v.string()),
    customDomainVerified: v.optional(v.boolean()),
    checkoutReservation: v.optional(v.object({ selection: v.string(), expires: v.number() })),
    managedHostnameId: v.optional(v.string()),
    managedEmailDomainId: v.optional(v.string()),
    domainVerificationSource: v.optional(v.literal("cloudflare")),

    // Stripe
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    trialEndsAt: v.optional(v.number()),
    subscriptionCanceledAt: v.optional(v.number()),

    // Branding
    logoUrl: v.optional(v.string()),
    primaryColor: v.optional(v.string()),
    secondaryColor: v.optional(v.string()),
    physicalAddress: v.optional(v.string()), // CAN-SPAM requirement

    // Social links
    socialLinks: v.optional(
      v.object({
        facebook: v.optional(v.string()),
        instagram: v.optional(v.string()),
        linkedin: v.optional(v.string()),
        youtube: v.optional(v.string()),
        twitter: v.optional(v.string()),
      })
    ),

    // Cloudflare custom hostname
    cloudflareHostnameId: v.optional(v.string()),

    // Website builder settings
    agentPhoto: v.optional(v.string()),
    agentBio: v.optional(v.string()),
    agentLicense: v.optional(v.string()),
    agentBrokerage: v.optional(v.string()),
    heroImageUrl: v.optional(v.string()),
    heroHeadline: v.optional(v.string()),
    heroSubheadline: v.optional(v.string()),
    testimonials: v.optional(
      v.array(
        v.object({
          name: v.string(),
          text: v.string(),
        })
      )
    ),
    blogEnabled: v.optional(v.boolean()),

    // Integration status
    emailDnsRecords: v.optional(v.array(v.object({ type: v.string(), name: v.string(), value: v.string() }))),
    resendDomainId: v.optional(v.string()),
    resendDomainVerified: v.optional(v.boolean()),
    emailVerificationSource: v.optional(v.literal("resend")),
    twilioSubAccountSid: v.optional(v.string()),
    twilio10dlcStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("approved"),
        v.literal("rejected")
      )
    ),
    mlsConnections: v.optional(v.array(v.string())),

    // Onboarding
    onboardingProgress: v.optional(
      v.object({
        contactsImported: v.optional(v.boolean()),
        qrCodeCreated: v.optional(v.boolean()),
        firstEmailSent: v.optional(v.boolean()),
        websiteConfigured: v.optional(v.boolean()),
      })
    ),
    onboardingCompletedAt: v.optional(v.number()),
    onboardingStep: v.optional(onboardingStepValidator),

    // Stripe lazy init mutex
    stripeSetupInProgress: v.optional(v.boolean()),

    createdAt: v.number(),
  })
    .index("by_clerkOrgId", ["clerkOrgId"])
    .index("by_subdomain", ["subdomain"])
    .index("by_customDomain", ["customDomain"])
    .index("by_ownerId", ["ownerId"])
    .index("by_stripeCustomerId", ["stripeCustomerId"])
    .index("by_stripeSubscriptionId", ["stripeSubscriptionId"]),

  // ─── Users (agents, admins within an org) ──────────────────────────
  users: defineTable({
    clerkUserId: v.string(),
    organizationId: v.id("organizations"),
    role: v.union(
      v.literal("owner"),
      v.literal("admin"),
      v.literal("agent"),
      v.literal("assistant")
    ),
    email: v.string(),
    name: v.string(),
    phone: v.optional(v.string()),
    agentPhoto: v.optional(v.string()),
    licenseNumber: v.optional(v.string()),
    brokerageName: v.optional(v.string()),
    bio: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_organizationId_and_clerkUserId", ["organizationId", "clerkUserId"])
    .index("by_organizationId", ["organizationId"]),

  // ─── Contacts (CRM leads/clients) ─────────────────────────────────
  contacts: defineTable({
    organizationId: v.id("organizations"),
    primaryName: v.string(),
    spouseName: v.optional(v.string()),
    primaryPhone: v.optional(v.string()),
    spousePhone: v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    spouseEmail: v.optional(v.string()),
    mailingAddress: v.optional(
      v.object({
        street: v.string(),
        city: v.string(),
        state: v.string(),
        zip: v.string(),
      })
    ),
    secondaryAddress: v.optional(
      v.object({
        street: v.string(),
        city: v.string(),
        state: v.string(),
        zip: v.string(),
      })
    ),
    source: v.optional(
      v.union(
        v.literal("website"),
        v.literal("openHouse"),
        v.literal("referral"),
        v.literal("socialMedia"),
        v.literal("manual"),
        v.literal("other")
      )
    ),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    unsubscribed: v.optional(v.boolean()),
    behavioralScore: v.optional(v.number()), // Rolling 30-day score
    portalLinked: v.optional(v.boolean()),
    portalClerkUserId: v.optional(v.string()),
    lastContactedAt: v.optional(v.number()),
    deletedAt: v.optional(v.number()), // Soft delete timestamp
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_email", ["organizationId", "primaryEmail"])
    .index("by_portalClerkUserId", ["portalClerkUserId"]),

  // ─── Contact Activity (behavioral tracking) ────────────────────────
  contactActivity: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    activityType: v.union(
      v.literal("listing_view"),
      v.literal("search"),
      v.literal("favorite"),
      v.literal("showing_request"),
      v.literal("page_view"),
      v.literal("email_open"),
      v.literal("email_click"),
      v.literal("open_house_visit"),
      v.literal("qr_scan")
    ),
    timestamp: v.number(),
    sessionId: v.optional(v.string()),
    metadata: v.optional(v.any()), // Flexible: listing details, search criteria, etc.
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_contactId_timestamp", ["contactId", "timestamp"])
    .index("by_organizationId_timestamp", ["organizationId", "timestamp"]),

  // ─── Communications (email, SMS, calls, notes) ─────────────────────
  communications: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    channel: v.union(
      v.literal("email"),
      v.literal("sms"),
      v.literal("call"),
      v.literal("note")
    ),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("sent"),
        v.literal("delivered"),
        v.literal("opened"),
        v.literal("clicked"),
        v.literal("bounced"),
        v.literal("complained"),
        v.literal("failed")
      )
    ),
    externalId: v.optional(v.string()), // Resend messageId or Twilio SID
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_externalId", ["externalId"]),

  // ─── Listings (MLS property data) ──────────────────────────────────
  listings: defineTable({
    organizationId: v.id("organizations"),
    mlsId: v.string(),
    address: v.string(),
    city: v.optional(v.string()),
    state: v.optional(v.string()),
    zip: v.optional(v.string()),
    price: v.number(),
    beds: v.optional(v.number()),
    baths: v.optional(v.number()),
    sqft: v.optional(v.number()),
    propertyType: v.optional(
      v.union(
        v.literal("singleFamily"),
        v.literal("condo"),
        v.literal("townhome"),
        v.literal("multiFamily"),
        v.literal("land"),
        v.literal("other")
      )
    ),
    description: v.optional(v.string()),
    photoUrls: v.optional(v.array(v.string())),
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    mlsStatus: v.union(
      v.literal("active"),
      v.literal("pending"),
      v.literal("sold"),
      v.literal("withdrawn")
    ),
    openHouses: v.optional(
      v.array(
        v.object({
          date: v.string(),
          startTime: v.string(),
          endTime: v.string(),
        })
      )
    ),
    isNewConstruction: v.optional(v.boolean()),
    yearBuilt: v.optional(v.number()),
    lotSize: v.optional(v.number()),
    communityName: v.optional(v.string()),
    rawData: v.optional(v.any()), // Full MLS record for reference
    lastSyncedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_mlsId", ["organizationId", "mlsId"])
    .index("by_organizationId_status", ["organizationId", "mlsStatus"]),

  // ─── Saved Searches ────────────────────────────────────────────────
  savedSearches: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    name: v.string(),
    criteria: v.object({
      minPrice: v.optional(v.number()),
      maxPrice: v.optional(v.number()),
      minBeds: v.optional(v.number()),
      maxBeds: v.optional(v.number()),
      minBaths: v.optional(v.number()),
      maxBaths: v.optional(v.number()),
      minSqft: v.optional(v.number()),
      maxSqft: v.optional(v.number()),
      propertyTypes: v.optional(v.array(v.string())),
      communities: v.optional(v.array(v.string())),
      zips: v.optional(v.array(v.string())),
      keywords: v.optional(v.string()),
    }),
    alertFrequency: v.union(
      v.literal("instant"),
      v.literal("daily"),
      v.literal("weekly")
    ),
    lastAlertAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"]),

  // ─── Favorites ─────────────────────────────────────────────────────
  favorites: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    listingId: v.id("listings"),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"]),

  // ─── Showing Requests ──────────────────────────────────────────────
  showingRequests: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    listingId: v.id("listings"),
    preferredDateTime: v.number(),
    notes: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("confirmed"),
      v.literal("completed"),
      v.literal("canceled")
    ),
    agentResponse: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"]),

  // ─── Transactions ──────────────────────────────────────────────────
  transactions: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    propertyAddress: v.string(),
    price: v.optional(v.number()),
    closingDate: v.optional(v.number()),
    type: v.union(
      v.literal("buyer"),
      v.literal("seller"),
      v.literal("dual")
    ),
    status: v.union(
      v.literal("active"),
      v.literal("pending"),
      v.literal("closed"),
      v.literal("canceled")
    ),
    checklistTemplate: v.optional(
      v.union(
        v.literal("buyer"),
        v.literal("seller"),
        v.literal("dual")
      )
    ),
    notes: v.optional(v.string()),
    progressPercent: v.optional(v.number()),
    overdueCount: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_organizationId_status", ["organizationId", "status"]),

  // ─── Transaction Checklist Items ──────────────────────────────────
  transactionChecklistItems: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    itemId: v.string(),
    title: v.string(),
    dueDate: v.optional(v.number()),
    completed: v.boolean(),
    completedAt: v.optional(v.number()),
    order: v.number(),
  })
    .index("by_transactionId", ["transactionId"])
    .index("by_organizationId", ["organizationId"]),

  // ─── Transaction Timeline Events ──────────────────────────────────
  transactionTimelineEvents: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    action: v.string(),
    timestamp: v.number(),
    details: v.optional(v.string()),
  })
    .index("by_transactionId", ["transactionId"])
    .index("by_organizationId", ["organizationId"]),

  // ─── Transaction Documents ─────────────────────────────────────────
  transactionDocuments: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    name: v.string(),
    url: v.string(),
    storageId: v.optional(v.string()),
    category: v.union(
      v.literal("contract"),
      v.literal("disclosure"),
      v.literal("hoa"),
      v.literal("financing"),
      v.literal("title"),
      v.literal("insurance"),
      v.literal("inspection"),
      v.literal("other")
    ),
    externalSignUrl: v.optional(v.string()),
    uploadedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_transactionId", ["transactionId"]),

  // ─── Email Templates ───────────────────────────────────────────────
  emailTemplates: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    subject: v.string(),
    body: v.string(), // Rich text (HTML)
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
    variables: v.optional(v.array(v.string())), // e.g. ["firstName", "agentName"]
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Drip Campaigns ────────────────────────────────────────────────
  dripCampaigns: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    triggerTag: v.optional(v.string()), // Tag that auto-enrolls contacts
    steps: v.array(
      v.object({
        delayDays: v.number(),
        templateId: v.id("emailTemplates"),
        channel: v.union(v.literal("email"), v.literal("sms")),
      })
    ),
    isActive: v.boolean(),
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Drip Enrollments ──────────────────────────────────────────────
  dripEnrollments: defineTable({
    organizationId: v.id("organizations"),
    campaignId: v.id("dripCampaigns"),
    contactId: v.id("contacts"),
    status: v.union(
      v.literal("active"),
      v.literal("paused"),
      v.literal("completed"),
      v.literal("unsubscribed")
    ),
    currentStep: v.number(),
    nextActionAt: v.optional(v.number()),
    enrolledAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_campaignId", ["campaignId"])
    .index("by_status_nextActionAt", ["status", "nextActionAt"]),

  // ─── Alerts ────────────────────────────────────────────────────────
  alerts: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.optional(v.id("contacts")),
    type: v.union(
      v.literal("system"),
      v.literal("activity"),
      v.literal("behavioral")
    ),
    message: v.string(),
    isRead: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_isRead", ["organizationId", "isRead"]),

  // ─── Usage Ledger ──────────────────────────────────────────────────
  usageLedger: defineTable({
    organizationId: v.id("organizations"),
    billingPeriodStart: v.number(),
    billingPeriodEnd: v.number(),
    emailsSent: v.number(),
    emailsLimit: v.number(),
    smsSent: v.number(),
    smsLimit: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_billingPeriodStart", ["organizationId", "billingPeriodStart"]),

  // ─── QR Codes ──────────────────────────────────────────────────────
  qrCodes: defineTable({
    organizationId: v.id("organizations"),
    code: v.string(), // Unique short code
    type: v.union(
      v.literal("contact"),
      v.literal("openHouse"),
      v.literal("newConstruction")
    ),
    destinationUrl: v.string(),
    scanCount: v.number(),
    associatedListingId: v.optional(v.id("listings")),
    associatedContactId: v.optional(v.id("contacts")),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_code", ["code"]),

  // ─── Blog Posts ────────────────────────────────────────────────────
  blogPosts: defineTable({
    organizationId: v.id("organizations"),
    title: v.string(),
    slug: v.string(),
    content: v.string(), // Rich text (HTML)
    featuredImageUrl: v.optional(v.string()),
    isPublished: v.boolean(),
    publishedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_slug", ["organizationId", "slug"]),

  // ─── Tasks ─────────────────────────────────────────────────────────
  tasks: defineTable({
    organizationId: v.id("organizations"),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    linkedContactId: v.optional(v.id("contacts")),
    linkedTransactionId: v.optional(v.id("transactions")),
    assignedTo: v.optional(v.id("users")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high"))
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("in_progress"),
      v.literal("completed")
    ),
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Newsletters ────────────────────────────────────────────────────
  newsletters: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    subject: v.string(),
    body: v.string(), // Rich text (HTML)
    blocks: v.optional(
      v.array(
        v.object({
          type: v.string(), // "featuredListings" | "marketStats" | "agentMessage" | "communitySpotlight" | "ctaButton" | "socialLinks" | "divider"
          content: v.optional(v.any()),
        })
      )
    ),
    recipientFilter: v.optional(
      v.union(v.literal("all"), v.literal("tags"), v.literal("manual"))
    ),
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
    recipientCount: v.optional(v.number()),
    status: v.union(
      v.literal("draft"),
      v.literal("scheduled"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("failed")
    ),
    scheduledAt: v.optional(v.number()),
    sentAt: v.optional(v.number()),
    stats: v.optional(
      v.object({
        sent: v.number(),
        opens: v.number(),
        clicks: v.number(),
        bounces: v.number(),
      })
    ),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_status", ["status"]),

  // ─── Feature Flags ─────────────────────────────────────────────────
  featureFlags: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    isEnabled: v.boolean(),
    scope: v.union(
      v.literal("global"),
      v.literal("tier"),
      v.literal("org"),
      v.literal("percentage")
    ),
    tiers: v.optional(
      v.array(
        v.union(
          v.literal("solo"),
          v.literal("team"),
          v.literal("brokerage")
        )
      )
    ),
    orgIds: v.optional(v.array(v.id("organizations"))),
    percentage: v.optional(v.number()),
  }).index("by_name", ["name"]),

  // ─── Verification Results ──────────────────────────────────────────
  verificationResults: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    field: v.union(
      v.literal("primaryEmail"),
      v.literal("spouseEmail"),
      v.literal("primaryPhone"),
      v.literal("spousePhone")
    ),
    value: v.string(), // The email or phone that was verified
    provider: v.union(
      v.literal("zerobounce"),
      v.literal("numverify"),
      v.literal("mock")
    ),
    status: v.union(
      v.literal("valid"),
      v.literal("invalid"),
      v.literal("catch_all"),
      v.literal("unknown"),
      v.literal("spamtrap"),
      v.literal("pending")
    ),
    lineType: v.optional(
      v.union(
        v.literal("mobile"),
        v.literal("landline"),
        v.literal("voip"),
        v.literal("unknown")
      )
    ),
    carrier: v.optional(v.string()),
    rawResponse: v.optional(v.any()),
    verifiedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_contactId_field", ["contactId", "field"]),

  // ─── LEEPA Property Records ────────────────────────────────────────
  propertyRecords: defineTable({
    organizationId: v.id("organizations"),
    parcelId: v.string(),
    ownerName: v.optional(v.string()),
    mailingAddress: v.optional(v.string()),
    propertyAddress: v.string(),
    subdivision: v.optional(v.string()),
    assessedValue: v.optional(v.number()),
    marketValue: v.optional(v.number()),
    yearBuilt: v.optional(v.number()),
    landUse: v.optional(v.string()),
    acreage: v.optional(v.number()),
    rawData: v.optional(v.any()),
    lastFetchedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_parcelId", ["parcelId"])
    .index("by_subdivision", ["subdivision"]),

  // ─── Social Posts ──────────────────────────────────────────────────
  socialPosts: defineTable({
    organizationId: v.id("organizations"),
    content: v.string(),
    platforms: v.array(
      v.union(
        v.literal("facebook"),
        v.literal("instagram"),
        v.literal("linkedin")
      )
    ),
    imageUrls: v.optional(v.array(v.string())),
    scheduledAt: v.optional(v.number()),
    publishedAt: v.optional(v.number()),
    status: v.union(
      v.literal("draft"),
      v.literal("scheduled"),
      v.literal("publishing"),
      v.literal("published"),
      v.literal("failed")
    ),
    errorMessage: v.optional(v.string()),
    platformResults: v.optional(v.any()), // Per-platform post IDs, errors
    engagement: v.optional(
      v.object({
        likes: v.optional(v.number()),
        comments: v.optional(v.number()),
        shares: v.optional(v.number()),
        clicks: v.optional(v.number()),
      })
    ),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_status", ["status"])
    .index("by_scheduledAt", ["scheduledAt"]),

  // ─── Social Account Connections ────────────────────────────────────
  socialAccounts: defineTable({
    organizationId: v.id("organizations"),
    platform: v.union(
      v.literal("facebook"),
      v.literal("instagram"),
      v.literal("linkedin")
    ),
    accountName: v.string(),
    accountId: v.string(), // Platform-specific account/page ID
    accessToken: v.optional(v.string()), // Encrypted in production
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
    isConnected: v.boolean(),
    connectedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_platform", ["organizationId", "platform"]),

  // ─── Audience Segments ─────────────────────────────────────────────
  audienceSegments: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    description: v.optional(v.string()),
    filters: v.object({
      tags: v.optional(v.array(v.string())),
      minScore: v.optional(v.number()),
      maxScore: v.optional(v.number()),
      sources: v.optional(v.array(v.string())),
      lastActivityDays: v.optional(v.number()), // Active in last N days
      hasEmail: v.optional(v.boolean()),
      hasPhone: v.optional(v.boolean()),
    }),
    matchCount: v.optional(v.number()),
    lastExportedAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Rate Limits ───────────────────────────────────────────────────
  rateLimits: defineTable({
    key: v.string(),
    timestamps: v.array(v.number()),
    expiresAt: v.number(),
  }).index("by_key", ["key"]),

  // ─── Email Sync Accounts ──────────────────────────────────────────
  emailSyncAccounts: defineTable({
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    provider: v.union(v.literal("gmail"), v.literal("outlook")),
    emailAddress: v.string(),
    accessToken: v.optional(v.string()), // Encrypted in production
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
    isConnected: v.boolean(),
    syncEnabled: v.boolean(),
    syncMode: v.union(
      v.literal("all"),
      v.literal("contacts_only")
    ),
    lastSyncAt: v.optional(v.number()),
    lastSyncCursor: v.optional(v.string()), // Provider-specific sync token
    connectedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_userId", ["userId"])
    .index("by_provider", ["provider"]),
});
