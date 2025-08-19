# Crypto Node Worker

A Node.js service for fetching and storing cryptocurrency candle data from Coinbase Pro API.

## Features

- **Real-time Updates**: Continuously fetches 1-minute candle data for all tracked symbols
- **Historical Backfill**: Fill gaps in historical data for any time range
- **Product Synchronization**: Automatically discovers and tracks new USD trading pairs
- **Database Storage**: Uses Prisma ORM with PostgreSQL for efficient data storage
- **Job Tracking**: Monitors fetch operations with status tracking
- **Error Handling**: Robust retry logic and error recovery

## Setup

1. **Install Dependencies**
   ```bash
   pnpm install
   ```

2. **Environment Configuration**
   ```bash
   cp .env.example .env
   # Edit .env with your database URL and optional Coinbase Pro API credentials
   ```

3. **Database Setup**
   ```bash
   # Generate Prisma client
   pnpm prisma generate
   
   # Run migrations (if you have a database)
   pnpm prisma migrate deploy
   ```

## Usage

### Sync Products
Discover and add all USD trading pairs from Coinbase Pro:
```bash
pnpm run sync
```

### Start Worker
Start continuous 1-minute candle updates:
```bash
# Default 1-minute interval
pnpm run worker

# Custom interval (5 minutes)
pnpm run cli start-worker 5
```

### Backfill Data
Fill historical data for all symbols:
```bash
# Last 7 days (default)
pnpm run backfill

# Last 30 days
pnpm run cli backfill-all 30

# Specific symbol for 90 days
pnpm run cli backfill BTC-USD 90

# 12 months of historical data
pnpm run cli backfill-historical 12
```

### Check Status
View worker status and data summary:
```bash
pnpm run status
```

## CLI Commands

```bash
# Full command syntax
pnpm run cli <command> [options]

# Available commands:
sync-products              # Sync products from Coinbase
start-worker [interval]    # Start worker (default: 1 minute)
backfill <symbol> [days]   # Backfill specific symbol (default: 30 days)
backfill-all [days]        # Backfill all symbols (default: 7 days)
backfill-historical [months] # Backfill historical data (default: 12 months)
status                     # Show worker status
```

## Environment Variables

```env
DATABASE_URL="postgresql://username:password@localhost:5432/crypto_worker"
COINBASE_API_KEY=""        # Optional: for authenticated requests
COINBASE_API_SECRET=""     # Optional: increases rate limits
COINBASE_PASSPHRASE=""     # Optional: but recommended for production
NODE_ENV="development"
```

## Database Schema

The service uses the following main tables:
- `historical_candles`: OHLCV candle data with 1-minute granularity
- `tracked_symbols`: Active trading pairs to monitor
- `fetcher_jobs`: Job tracking for backfill and cron operations

## Architecture

- **CoinbaseClient**: Handles API requests with rate limiting and batch processing
- **DatabaseService**: Prisma-based data access layer with upsert logic
- **CandleWorker**: Main service orchestrating data fetching and storage
- **CLI**: Command-line interface for all operations