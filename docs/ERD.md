# Database

PostgreSQL. The schema is [prisma/schema.prisma](../prisma/schema.prisma) and the SQL is in [prisma/migrations](../prisma/migrations).

```mermaid
erDiagram
    Organization ||--o{ Membership : has
    User ||--o{ Membership : joins
    Organization ||--o{ Invitation : sends
    Organization ||--o{ Subscription : holds
    Organization ||--o{ Payment : makes
    Organization ||--o{ Task : owns
    Organization |o--o{ AuditLog : records
    User |o--o{ AuditLog : acts
    Membership |o--o{ Task : "is assigned"
    Plan ||--o{ Subscription : "sold as"
    Plan ||--o{ Payment : "paid for"
    Subscription |o--o| Payment : "activated by"
    User ||--o{ Session : "signs in"
    User ||--o{ PasswordResetToken : requests

    Organization {
        string id PK
        string name
        enum status "ACTIVE, SUSPENDED"
    }
    User {
        string id PK
        string email UK
        string passwordHash
        enum status "ACTIVE, DISABLED"
        boolean isPlatformAdmin
    }
    Membership {
        string id PK
        string organizationId FK
        string userId FK
        enum role "ORG_ADMIN, MANAGER, MEMBER"
        enum status "ACTIVE, INACTIVE"
    }
    Invitation {
        string id PK
        string organizationId FK
        string email
        enum role
        string tokenHash UK
        datetime expiresAt
    }
    Plan {
        string id PK
        string name UK
        int tier
        int monthlyPrice "smallest unit"
        int yearlyPrice "smallest unit"
        string currency
        string[] features
        int maxMembers
        boolean isActive
    }
    Subscription {
        string id PK
        string organizationId FK
        string planId FK
        enum billingCycle "null when free"
        enum status "ACTIVE, REPLACED, CANCELLED"
        datetime startsAt
        datetime endsAt "null when free"
    }
    Payment {
        string id PK
        string organizationId FK
        string planId FK
        string subscriptionId FK
        int amount
        string currency
        enum status "CREATED, PAID, FAILED, CANCELLED"
        string razorpayOrderId UK
        string razorpayPaymentId UK
    }
    Task {
        string id PK
        string organizationId FK
        string assigneeId FK
        enum status
    }
    AuditLog {
        string id PK
        string organizationId FK
        string actorId FK
        string action
        string message
    }
    WebhookEvent {
        string id PK "Razorpay event id"
        string type
    }
    RateLimit {
        string key PK
        int count
    }
```

## Rules the database enforces

| Rule | How |
|---|---|
| An organization never has two live subscriptions at once | Exclusion constraint over the period |
| A task's assignee is in the same organization | Composite foreign key (organization, user) to Membership |
| A person joins an organization once | Unique (organization, user) |
| A Razorpay order or payment is stored once | Unique columns |
| A webhook event is processed once | Primary key is the event id |
| A payment is PAID only with a payment id and time | Check constraint |
| Plan prices are both free or both paid; at least one seat | Check constraints |

## Design decisions

- **Scheduled and expired are worked out from dates**, not stored. A plan ends or begins on time without a background job that could fail.
- **Money is whole paise**, so there is no rounding.
- **Transactions** cover registration, accepting an invitation, plan changes, and payment settlement. Seat and plan checks also lock the organization row, so parallel requests can't slip past a limit.
- **Indexes** cover organization-scoped lists, dates and status filters.

## Set up

`npm run db:deploy` applies migrations and `npm run db:seed` adds three plans, two organizations and the demo accounts. The seed can be run again safely.
