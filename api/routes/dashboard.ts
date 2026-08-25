import { Router, type Request, type Response } from 'express'
import * as dashboardService from '../services/dashboardService.js'

const router = Router()

router.get('/stats', (req: Request, res: Response): void => {
  try {
    const stats = dashboardService.getDashboardStats()
    res.json({ success: true, data: stats })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取仪表盘统计失败'
    res.status(500).json({ success: false, error: message })
  }
})

export default router
