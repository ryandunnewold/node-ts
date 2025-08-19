import dotenv from 'dotenv';
import { CandleWorker } from './services/worker';
import { subDays, subMonths } from 'date-fns';

dotenv.config();

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  const worker = new CandleWorker();

  try {
    await worker.initialize();

    switch (command) {
      case 'sync-products':
        console.log('Syncing products from Coinbase...');
        await worker.syncProducts();
        break;

      case 'start-worker':
        const interval = parseInt(args[1]) || 1;
        console.log(`Starting worker with ${interval} minute interval...`);
        await worker.startWorker(interval);
        
        process.on('SIGINT', async () => {
          console.log('\nReceived SIGINT, shutting down gracefully...');
          await worker.stopWorker();
          await worker.shutdown();
          process.exit(0);
        });
        
        console.log('Worker is running. Press Ctrl+C to stop.');
        break;

      case 'backfill':
        const symbol = args[1];
        const daysBack = parseInt(args[2]) || 30;
        
        if (!symbol) {
          console.error('Usage: backfill <symbol> [days_back]');
          process.exit(1);
        }
        
        const startDate = subDays(new Date(), daysBack);
        console.log(`Backfilling ${symbol} for ${daysBack} days...`);
        await worker.backfillSymbol(symbol, startDate);
        break;

      case 'backfill-all':
        const daysBackAll = parseInt(args[1]) || 7;
        const startDateAll = subDays(new Date(), daysBackAll);
        
        console.log(`Backfilling all symbols for ${daysBackAll} days...`);
        await worker.backfillAllSymbols(startDateAll);
        break;

      case 'backfill-historical':
        const monthsBack = parseInt(args[1]) || 12;
        const historicalStart = subMonths(new Date(), monthsBack);
        
        console.log(`Backfilling all symbols for ${monthsBack} months...`);
        await worker.backfillAllSymbols(historicalStart);
        break;

      case 'status':
        const status = await worker.getStatus();
        console.log('Worker Status:');
        console.log(`Running: ${status.isRunning}`);
        console.log(`Tracked Symbols: ${status.trackedSymbols}`);
        console.log('\nSample Symbol Status:');
        status.sampleStatus.forEach((s: any) => {
          console.log(`${s.symbol}: ${s.candleCount} candles (${s.earliestCandle} to ${s.latestCandle})`);
        });
        break;

      default:
        console.log('Available commands:');
        console.log('  sync-products              - Sync products from Coinbase');
        console.log('  start-worker [interval]    - Start the candle worker (default: 1 minute)');
        console.log('  backfill <symbol> [days]   - Backfill a specific symbol (default: 30 days)');
        console.log('  backfill-all [days]        - Backfill all symbols (default: 7 days)');
        console.log('  backfill-historical [months] - Backfill historical data (default: 12 months)');
        console.log('  status                     - Show worker status');
        console.log('\nExamples:');
        console.log('  npm run start sync-products');
        console.log('  npm run start start-worker 5');
        console.log('  npm run start backfill BTC-USD 90');
        console.log('  npm run start backfill-all 30');
        break;
    }
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    if (command !== 'start-worker') {
      await worker.shutdown();
    }
  }
}

if (require.main === module) {
  main();
}