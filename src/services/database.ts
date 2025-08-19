import { PrismaClient } from '@prisma/client';
import { CandleData } from './coinbase';

export class DatabaseService {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  async connect(): Promise<void> {
    try {
      await this.prisma.$connect();
      console.log('Connected to database');
    } catch (error) {
      console.error('Failed to connect to database:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }

  async saveCandles(symbol: string, candles: CandleData[], granularity: number = 60): Promise<void> {
    const data = candles.map(candle => ({
      symbol,
      price: candle.close,
      candleVolume: candle.volume,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      timestamp: candle.time,
      granularity
    }));

    try {
      await this.prisma.historicalCandle.createMany({
        data,
        skipDuplicates: true
      });
      console.log(`Saved ${data.length} candles for ${symbol}`);
    } catch (error) {
      console.error(`Error saving candles for ${symbol}:`, error);
      throw error;
    }
  }

  async getLatestCandleTime(symbol: string, granularity: number = 60): Promise<Date | null> {
    try {
      const latestCandle = await this.prisma.historicalCandle.findFirst({
        where: {
          symbol,
          granularity
        },
        orderBy: {
          timestamp: 'desc'
        },
        select: {
          timestamp: true
        }
      });

      return latestCandle?.timestamp || null;
    } catch (error) {
      console.error(`Error getting latest candle time for ${symbol}:`, error);
      return null;
    }
  }

  async getTrackedSymbols(): Promise<string[]> {
    try {
      const symbols = await this.prisma.trackedSymbol.findMany({
        where: {
          active: true
        },
        select: {
          symbol: true
        }
      });

      return symbols.map(s => s.symbol);
    } catch (error) {
      console.error('Error getting tracked symbols:', error);
      return [];
    }
  }

  async addTrackedSymbol(symbol: string, displayName?: string, category?: string): Promise<void> {
    try {
      await this.prisma.trackedSymbol.upsert({
        where: { symbol },
        update: { 
          active: true,
          displayName,
          category,
          updatedAt: new Date()
        },
        create: {
          symbol,
          displayName,
          category,
          active: true
        }
      });
      console.log(`Added tracked symbol: ${symbol}`);
    } catch (error) {
      console.error(`Error adding tracked symbol ${symbol}:`, error);
      throw error;
    }
  }

  async createFetcherJob(jobType: 'backfill' | 'cron', metadata?: any): Promise<number> {
    try {
      const job = await this.prisma.fetcherJob.create({
        data: {
          jobType,
          status: 'pending',
          metadata
        }
      });
      return job.id;
    } catch (error) {
      console.error('Error creating fetcher job:', error);
      throw error;
    }
  }

  async updateFetcherJob(
    jobId: number, 
    status: 'pending' | 'running' | 'completed' | 'failed',
    error?: string
  ): Promise<void> {
    try {
      const updateData: any = { status };
      
      if (status === 'running') {
        updateData.startedAt = new Date();
      } else if (status === 'completed' || status === 'failed') {
        updateData.completedAt = new Date();
      }
      
      if (error) {
        updateData.error = error;
      }

      await this.prisma.fetcherJob.update({
        where: { id: jobId },
        data: updateData
      });
    } catch (error) {
      console.error(`Error updating fetcher job ${jobId}:`, error);
      throw error;
    }
  }

  async getCandleCount(symbol: string, granularity: number = 60): Promise<number> {
    try {
      return await this.prisma.historicalCandle.count({
        where: {
          symbol,
          granularity
        }
      });
    } catch (error) {
      console.error(`Error getting candle count for ${symbol}:`, error);
      return 0;
    }
  }

  async getDateRange(symbol: string, granularity: number = 60): Promise<{ earliest: Date | null, latest: Date | null }> {
    try {
      const [earliest, latest] = await Promise.all([
        this.prisma.historicalCandle.findFirst({
          where: { symbol, granularity },
          orderBy: { timestamp: 'asc' },
          select: { timestamp: true }
        }),
        this.prisma.historicalCandle.findFirst({
          where: { symbol, granularity },
          orderBy: { timestamp: 'desc' },
          select: { timestamp: true }
        })
      ]);

      return {
        earliest: earliest?.timestamp || null,
        latest: latest?.timestamp || null
      };
    } catch (error) {
      console.error(`Error getting date range for ${symbol}:`, error);
      return { earliest: null, latest: null };
    }
  }
}