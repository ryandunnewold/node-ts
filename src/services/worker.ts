import { CoinbaseClient, Product } from './coinbase';
import { DatabaseService } from './database';
import { addMinutes, subDays } from 'date-fns';

export class CandleWorker {
  private coinbase: CoinbaseClient;
  private database: DatabaseService;
  private isRunning: boolean = false;
  private updateInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.coinbase = new CoinbaseClient();
    this.database = new DatabaseService();
  }

  async initialize(): Promise<void> {
    await this.database.connect();
    console.log('Worker initialized');
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
    await this.database.disconnect();
    console.log('Worker shutdown complete');
  }

  async syncProducts(): Promise<void> {
    try {
      console.log('Syncing products from Coinbase...');
      const products = await this.coinbase.getProducts();
      
      for (const product of products) {
        await this.database.addTrackedSymbol(
          product.id,
          `${product.base_currency}/${product.quote_currency}`,
          this.categorizeProduct(product)
        );
      }
      
      console.log(`Synced ${products.length} products`);
    } catch (error) {
      console.error('Error syncing products:', error);
      throw error;
    }
  }

  async startWorker(intervalMinutes: number = 1): Promise<void> {
    if (this.isRunning) {
      console.log('Worker is already running');
      return;
    }

    this.isRunning = true;
    console.log(`Starting worker with ${intervalMinutes}m interval`);

    const jobId = await this.database.createFetcherJob('cron', {
      intervalMinutes,
      startTime: new Date().toISOString()
    });

    await this.database.updateFetcherJob(jobId, 'running');

    try {
      await this.updateAllCandles();

      this.updateInterval = setInterval(async () => {
        if (!this.isRunning) return;
        
        try {
          await this.updateAllCandles();
        } catch (error) {
          console.error('Error in worker interval:', error);
        }
      }, intervalMinutes * 60 * 1000);

      console.log('Worker started successfully');
      await this.database.updateFetcherJob(jobId, 'completed');
    } catch (error) {
      await this.database.updateFetcherJob(jobId, 'failed', error.message);
      throw error;
    }
  }

  async stopWorker(): Promise<void> {
    console.log('Stopping worker...');
    this.isRunning = false;
    
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
    
    console.log('Worker stopped');
  }

  private async updateAllCandles(): Promise<void> {
    const symbols = await this.database.getTrackedSymbols();
    console.log(`Updating candles for ${symbols.length} symbols...`);

    const promises = symbols.map(symbol => this.updateSymbolCandles(symbol));
    const results = await Promise.allSettled(promises);

    const successful = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    console.log(`Update complete: ${successful} successful, ${failed} failed`);
  }

  private async updateSymbolCandles(symbol: string): Promise<void> {
    try {
      const latestTime = await this.database.getLatestCandleTime(symbol);
      const now = new Date();
      const startTime = latestTime ? addMinutes(latestTime, 1) : subDays(now, 1);

      if (startTime >= now) {
        return;
      }

      const candles = await this.coinbase.getHistoricRates(symbol, startTime, now, 60);
      
      if (candles.length > 0) {
        await this.database.saveCandles(symbol, candles, 60);
      }
    } catch (error) {
      console.error(`Error updating candles for ${symbol}:`, error);
      throw error;
    }
  }

  async backfillSymbol(
    symbol: string,
    startDate: Date,
    endDate?: Date,
    granularity: number = 60
  ): Promise<void> {
    const end = endDate || new Date();
    console.log(`Starting backfill for ${symbol} from ${startDate.toISOString()} to ${end.toISOString()}`);

    const jobId = await this.database.createFetcherJob('backfill', {
      symbol,
      startDate: startDate.toISOString(),
      endDate: end.toISOString(),
      granularity
    });

    await this.database.updateFetcherJob(jobId, 'running');

    try {
      const candles = await this.coinbase.getBatchHistoricRates(symbol, startDate, end, granularity);
      
      if (candles.length > 0) {
        await this.database.saveCandles(symbol, candles, granularity);
        console.log(`Backfill complete for ${symbol}: ${candles.length} candles saved`);
      } else {
        console.log(`No candles found for ${symbol} in the specified range`);
      }

      await this.database.updateFetcherJob(jobId, 'completed');
    } catch (error) {
      console.error(`Backfill failed for ${symbol}:`, error);
      await this.database.updateFetcherJob(jobId, 'failed', error.message);
      throw error;
    }
  }

  async backfillAllSymbols(startDate: Date, endDate?: Date): Promise<void> {
    const symbols = await this.database.getTrackedSymbols();
    console.log(`Starting backfill for ${symbols.length} symbols...`);

    for (const symbol of symbols) {
      try {
        await this.backfillSymbol(symbol, startDate, endDate);
        await this.delay(1000);
      } catch (error) {
        console.error(`Failed to backfill ${symbol}:`, error);
        continue;
      }
    }

    console.log('Backfill complete for all symbols');
  }

  async getStatus(): Promise<any> {
    const symbols = await this.database.getTrackedSymbols();
    const status = [];

    for (const symbol of symbols.slice(0, 10)) {
      const count = await this.database.getCandleCount(symbol);
      const dateRange = await this.database.getDateRange(symbol);
      
      status.push({
        symbol,
        candleCount: count,
        earliestCandle: dateRange.earliest,
        latestCandle: dateRange.latest
      });
    }

    return {
      isRunning: this.isRunning,
      trackedSymbols: symbols.length,
      sampleStatus: status
    };
  }

  private categorizeProduct(product: Product): string {
    const symbol = product.base_currency;
    
    const largeCap = ['BTC', 'ETH', 'BNB', 'XRP', 'ADA', 'SOL', 'DOT', 'AVAX'];
    const midCap = ['LINK', 'LTC', 'BCH', 'UNI', 'ATOM', 'FIL', 'VET', 'TRX'];
    
    if (largeCap.includes(symbol)) return 'large_cap';
    if (midCap.includes(symbol)) return 'mid_cap';
    return 'small_cap';
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}