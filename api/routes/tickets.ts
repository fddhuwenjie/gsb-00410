import { Router, type Request, type Response } from 'express'
import * as ticketService from '../services/ticketService.js'
import * as clauseService from '../services/clauseService.js'
import * as versionService from '../services/versionService.js'
import * as reportService from '../services/reportService.js'
import * as eventService from '../services/eventService.js'

const router = Router()

router.get('/', (req: Request, res: Response): void => {
  try {
    const filters = {
      status: req.query.status as string | undefined,
      contractType: req.query.contractType as string | undefined,
      search: req.query.search as string | undefined,
    }
    const tickets = ticketService.getTickets(filters)
    res.json({ success: true, data: tickets })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取工单列表失败'
    res.status(500).json({ success: false, error: message })
  }
})

router.post('/', (req: Request, res: Response): void => {
  try {
    const ticket = ticketService.createTicket(req.body)
    res.status(201).json({ success: true, data: ticket })
  } catch (error) {
    const message = error instanceof Error ? error.message : '创建工单失败'
    const status = message.includes('必须') ? 400 : 500
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id', (req: Request, res: Response): void => {
  try {
    const ticket = ticketService.getTicketById(req.params.id)
    if (!ticket) {
      res.status(404).json({ success: false, error: '工单不存在' })
      return
    }
    res.json({ success: true, data: ticket })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取工单详情失败'
    res.status(500).json({ success: false, error: message })
  }
})

router.put('/:id/assign', (req: Request, res: Response): void => {
  try {
    const { assignee, operator } = req.body
    if (!assignee) {
      res.status(400).json({ success: false, error: '请指定审阅人' })
      return
    }
    if (!operator || !String(operator).trim()) {
      res.status(400).json({ success: false, error: '请指定分配操作人' })
      return
    }
    const ticket = ticketService.assignTicket(req.params.id, assignee, String(operator).trim())
    res.json({ success: true, data: ticket })
  } catch (error) {
    const message = error instanceof Error ? error.message : '分配工单失败'
    const status = message.includes('不存在') ? 404 : 400
    res.status(status).json({ success: false, error: message })
  }
})

router.put('/:id/submit', (req: Request, res: Response): void => {
  try {
    const { submittedBy } = req.body
    if (!submittedBy) {
      res.status(400).json({ success: false, error: '请指定提交人' })
      return
    }
    const ticket = ticketService.submitTicket(req.params.id, submittedBy)
    res.json({ success: true, data: ticket })
  } catch (error) {
    const message = error instanceof Error ? error.message : '提交工单失败'
    const status = message.includes('不存在') ? 404 : 400
    res.status(status).json({ success: false, error: message })
  }
})

router.put('/:id/return', (req: Request, res: Response): void => {
  try {
    const { reason, returnedBy } = req.body
    if (!reason || !returnedBy) {
      res.status(400).json({ success: false, error: '请提供退回原因和退回人' })
      return
    }
    const ticket = ticketService.returnTicket(req.params.id, reason, returnedBy)
    res.json({ success: true, data: ticket })
  } catch (error) {
    const message = error instanceof Error ? error.message : '退回工单失败'
    const status = message.includes('不存在') ? 404 : 400
    res.status(status).json({ success: false, error: message })
  }
})

router.put('/:id/archive', (req: Request, res: Response): void => {
  try {
    const { operator } = req.body || {}
    if (!operator || !String(operator).trim()) {
      res.status(400).json({ success: false, error: '请指定归档操作人' })
      return
    }
    const ticket = ticketService.archiveTicket(req.params.id, String(operator).trim())
    res.json({ success: true, data: ticket })
  } catch (error) {
    const message = error instanceof Error ? error.message : '归档工单失败'
    const status = message.includes('不存在') ? 404 : 400
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id/events', (req: Request, res: Response): void => {
  try {
    const events = eventService.getEventsByTicket(req.params.id)
    res.json({ success: true, data: events })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取工单操作时间线失败'
    const status = message.includes('不存在') ? 404 : 500
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id/clauses', (req: Request, res: Response): void => {
  try {
    const filters = {
      riskLevel: req.query.riskLevel as string | undefined,
      clauseStatus: req.query.clauseStatus as string | undefined,
      responsibleParty: req.query.responsibleParty as string | undefined,
    }
    const clauses = clauseService.getClauses(req.params.id, filters)
    res.json({ success: true, data: clauses })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取条款列表失败'
    const status = message.includes('不存在') ? 404 : 500
    res.status(status).json({ success: false, error: message })
  }
})

router.put('/:id/clauses/:clauseId', (req: Request, res: Response): void => {
  try {
    if (!req.body.reviewer || !String(req.body.reviewer).trim()) {
      res.status(400).json({ success: false, error: '请指定审阅操作人' })
      return
    }
    const clause = clauseService.updateClause(req.params.id, req.params.clauseId, req.body)
    res.json({ success: true, data: clause })
  } catch (error) {
    const message = error instanceof Error ? error.message : '更新条款失败'
    const status = message.includes('不存在') ? 404 : 400
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id/versions', (req: Request, res: Response): void => {
  try {
    const versions = versionService.getVersions(req.params.id)
    res.json({ success: true, data: versions })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取版本列表失败'
    const status = message.includes('不存在') ? 404 : 500
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id/versions/compare', (req: Request, res: Response): void => {
  try {
    const v1 = parseInt(req.query.v1 as string, 10)
    const v2 = parseInt(req.query.v2 as string, 10)
    if (isNaN(v1) || isNaN(v2)) {
      res.status(400).json({ success: false, error: '请提供有效的版本号(v1, v2)' })
      return
    }
    const comparison = versionService.compareVersions(req.params.id, v1, v2)
    res.json({ success: true, data: comparison })
  } catch (error) {
    const message = error instanceof Error ? error.message : '版本对比失败'
    const status = message.includes('不存在') ? 404 : 500
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id/report', (req: Request, res: Response): void => {
  try {
    const reportData = reportService.getReportData(req.params.id)
    res.json({ success: true, data: reportData })
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取报告数据失败'
    const status = message.includes('不存在') ? 404 : 500
    res.status(status).json({ success: false, error: message })
  }
})

router.get('/:id/report/export', (req: Request, res: Response): void => {
  try {
    const format = (req.query.format as string) || 'json'
    const result = reportService.exportReport(req.params.id, format)
    res.json({ success: true, data: result })
  } catch (error) {
    const message = error instanceof Error ? error.message : '导出报告失败'
    const status = message.includes('不存在') ? 404 : 500
    res.status(status).json({ success: false, error: message })
  }
})

export default router
