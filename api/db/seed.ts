import db from './database.js'
import { v4 as uuidv4 } from 'uuid'

interface ClauseData {
  id: string
  ticket_id: string
  version: number
  clause_index: number
  clause_title: string
  clause_content: string
  is_required: number
  risk_level: string
  review_opinion: string
  responsible_party: string
  clause_status: string
  reviewed_at: string | null
  reviewer: string | null
}

const clauseTemplates: Record<string, Array<{ title: string; content: string; isRequired: boolean }>> = {
  '采购合同': [
    { title: '标的物条款', content: '甲方购买乙方生产的工业设备，具体型号、数量及规格详见附件一。', isRequired: true },
    { title: '价格与支付条款', content: '合同总金额为人民币壹佰万元整，甲方应在合同签订后15个工作日内支付30%预付款。', isRequired: true },
    { title: '交货条款', content: '乙方应于收到预付款后45个工作日内将货物送达甲方指定地点。', isRequired: true },
    { title: '质量保证条款', content: '乙方保证所供货物符合国家标准及合同约定的技术参数，质保期为验收合格后12个月。', isRequired: false },
    { title: '违约责任条款', content: '任何一方违约，应向守约方支付合同总额10%的违约金。', isRequired: true },
    { title: '争议解决条款', content: '因本合同产生的争议，双方应协商解决；协商不成的，提交甲方所在地仲裁委员会仲裁。', isRequired: true },
    { title: '保密条款', content: '双方应对本合同内容及履行过程中知悉的对方商业秘密予以保密。', isRequired: false },
  ],
  '销售合同': [
    { title: '产品条款', content: '乙方向甲方采购定制化软件产品，具体功能需求详见需求说明书。', isRequired: true },
    { title: '价格与结算条款', content: '合同总价为人民币伍拾万元整，按里程碑分三期支付。', isRequired: true },
    { title: '交付条款', content: '乙方应在合同生效后60个工作日内完成产品交付及安装部署。', isRequired: true },
    { title: '验收条款', content: '甲方应在产品交付后10个工作日内完成验收，逾期视为验收通过。', isRequired: false },
    { title: '售后服务条款', content: '乙方提供自验收之日起24个月的免费维护服务。', isRequired: true },
    { title: '知识产权条款', content: '定制化部分的知识产权归甲方所有，通用模块知识产权归乙方所有。', isRequired: true },
    { title: '不可抗力条款', content: '因不可抗力导致合同无法履行的，受影响方应在3日内通知对方。', isRequired: false },
    { title: '合同终止条款', content: '任何一方提前30日书面通知对方，可终止本合同。', isRequired: false },
  ],
  '服务合同': [
    { title: '服务内容条款', content: '乙方为甲方提供信息技术咨询服务，服务范围包括系统架构设计和技术咨询。', isRequired: true },
    { title: '服务期限条款', content: '服务期限自合同签订之日起12个月。', isRequired: true },
    { title: '费用与支付条款', content: '服务费用为人民币叁拾万元整，按季度等额支付。', isRequired: true },
    { title: '人员条款', content: '乙方应安排具备相应资质的专业人员提供服务，人员变更需甲方同意。', isRequired: false },
    { title: '成果归属条款', content: '乙方在服务过程中产生的成果归甲方所有。', isRequired: true },
    { title: '保密条款', content: '乙方对甲方的商业信息和技术资料负有保密义务，保密期为合同终止后3年。', isRequired: true },
  ],
  '租赁合同': [
    { title: '租赁物条款', content: '甲方将位于商业中心的办公场地出租给乙方使用，面积约500平方米。', isRequired: true },
    { title: '租金条款', content: '月租金为人民币拾万元整，乙方应于每月5日前支付当月租金。', isRequired: true },
    { title: '租期条款', content: '租赁期限为3年，自2024年1月1日至2026年12月31日。', isRequired: true },
    { title: '装修条款', content: '乙方如需装修，应事先取得甲方书面同意，装修费用由乙方承担。', isRequired: false },
    { title: '维修条款', content: '房屋主体结构由甲方负责维修，内部设施由乙方负责维护。', isRequired: false },
    { title: '违约责任条款', content: '乙方逾期支付租金超过30日的，甲方有权解除合同并要求支付违约金。', isRequired: true },
    { title: '续租条款', content: '租赁期满前3个月，乙方享有优先续租权。', isRequired: true },
  ],
  '劳动合同': [
    { title: '合同期限条款', content: '本合同为固定期限劳动合同，期限为3年，自2024年3月1日起至2027年2月28日止。', isRequired: true },
    { title: '工作内容条款', content: '乙方担任高级工程师岗位，负责公司核心产品的研发工作。', isRequired: true },
    { title: '劳动报酬条款', content: '乙方月薪为人民币贰万伍仟元整，每月15日发放上月工资。', isRequired: true },
    { title: '工作时间条款', content: '实行标准工时制，每日工作8小时，每周工作40小时。', isRequired: false },
    { title: '社会保险条款', content: '甲方依法为乙方缴纳各项社会保险及住房公积金。', isRequired: true },
    { title: '竞业限制条款', content: '乙方离职后2年内不得在与甲方有竞争关系的单位任职，甲方按月支付竞业限制补偿金。', isRequired: true },
    { title: '培训条款', content: '甲方为乙方提供专业培训的，可约定服务期及违约金。', isRequired: false },
  ],
}

const riskLevels = ['高', '中', '低', '无', '未审阅']
const clauseStatuses = ['已确认', '已修改', '已关闭', '未审阅']
const reviewers = ['王法务', '李法务', '张法务']
const submitters = ['赵业务', '钱业务', '孙业务']

function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function generateClausesForTicket(
  ticketId: string,
  version: number,
  contractType: string,
  status: string,
  assignee: string | null
): ClauseData[] {
  const templates = clauseTemplates[contractType] || clauseTemplates['采购合同']
  return templates.map((template, index) => {
    const isReviewed = status !== '新建' && Math.random() > 0.3
    const riskLevel = isReviewed ? randomItem(riskLevels.filter(r => r !== '未审阅')) : '未审阅'
    const clauseStatus = isReviewed ? randomItem(clauseStatuses.filter(s => s !== '未审阅')) : '未审阅'
    return {
      id: uuidv4(),
      ticket_id: ticketId,
      version,
      clause_index: index + 1,
      clause_title: template.title,
      clause_content: template.content,
      is_required: template.isRequired ? 1 : 0,
      risk_level: riskLevel,
      review_opinion: isReviewed ? `第${version}版审阅意见` : '',
      responsible_party: isReviewed ? randomItem(reviewers) : '',
      clause_status: clauseStatus,
      reviewed_at: isReviewed ? new Date().toISOString() : null,
      reviewer: isReviewed ? assignee || randomItem(reviewers) : null,
    }
  })
}

export function seed(): void {
  const count = db.prepare('SELECT COUNT(*) as cnt FROM tickets').get() as { cnt: number }
  if (count.cnt > 0) return

  const now = new Date().toISOString()

  const ticketsData = [
    {
      contract_name: '2024年度办公设备采购合同',
      contract_amount: 1500000,
      party_a: '华为技术有限公司',
      party_b: '联想集团有限公司',
      contract_type: '采购合同',
      status: '新建',
      assignee: null,
    },
    {
      contract_name: '智能管理系统销售合同',
      contract_amount: 800000,
      party_a: '腾讯科技有限公司',
      party_b: '金蝶软件有限公司',
      contract_type: '销售合同',
      status: '已分配',
      assignee: '王法务',
    },
    {
      contract_name: '信息技术咨询服务合同',
      contract_amount: 350000,
      party_a: '阿里巴巴集团',
      party_b: '中软国际有限公司',
      contract_type: '服务合同',
      status: '审阅中',
      assignee: '李法务',
    },
    {
      contract_name: '商业中心办公场地租赁合同',
      contract_amount: 3600000,
      party_a: '万科企业股份有限公司',
      party_b: '字节跳动有限公司',
      contract_type: '租赁合同',
      status: '已退回',
      assignee: '张法务',
    },
    {
      contract_name: '高级工程师劳动合同',
      contract_amount: 900000,
      party_a: '百度在线网络技术有限公司',
      party_b: '陈明远',
      contract_type: '劳动合同',
      status: '已归档',
      assignee: '王法务',
    },
  ]

  const insertTicket = db.prepare(`
    INSERT INTO tickets (id, contract_name, contract_amount, party_a, party_b, contract_type, status, assignee, current_version, created_at, updated_at, returned_at, return_reason, archived_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const insertClause = db.prepare(`
    INSERT INTO clauses (id, ticket_id, version, clause_index, clause_title, clause_content, is_required, risk_level, review_opinion, responsible_party, clause_status, reviewed_at, reviewer)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const insertVersion = db.prepare(`
    INSERT INTO contract_versions (id, ticket_id, version, clauses_snapshot, submitted_at, submitted_by, change_summary)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const insertReturnRecord = db.prepare(`
    INSERT INTO return_records (id, ticket_id, from_version, reason, returned_at, returned_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `)

  const transaction = db.transaction(() => {
    for (const ticketData of ticketsData) {
      const ticketId = uuidv4()
      const version1Clauses = generateClausesForTicket(
        ticketId,
        1,
        ticketData.contract_type,
        ticketData.status,
        ticketData.assignee
      )

      insertTicket.run(
        ticketId,
        ticketData.contract_name,
        ticketData.contract_amount,
        ticketData.party_a,
        ticketData.party_b,
        ticketData.contract_type,
        ticketData.status,
        ticketData.assignee,
        1,
        now,
        now,
        ticketData.status === '已退回' ? now : null,
        ticketData.status === '已退回' ? '部分条款风险等级过高，需修改后重新提交' : null,
        ticketData.status === '已归档' ? now : null
      )

      for (const clause of version1Clauses) {
        insertClause.run(
          clause.id,
          clause.ticket_id,
          clause.version,
          clause.clause_index,
          clause.clause_title,
          clause.clause_content,
          clause.is_required,
          clause.risk_level,
          clause.review_opinion,
          clause.responsible_party,
          clause.clause_status,
          clause.reviewed_at,
          clause.reviewer
        )
      }

      const version1Snapshot = JSON.stringify(version1Clauses.map(c => ({
        clause_index: c.clause_index,
        clause_title: c.clause_title,
        clause_content: c.clause_content,
        is_required: c.is_required,
        risk_level: c.risk_level,
        review_opinion: c.review_opinion,
        responsible_party: c.responsible_party,
        clause_status: c.clause_status,
      })))

      insertVersion.run(
        uuidv4(),
        ticketId,
        1,
        version1Snapshot,
        now,
        randomItem(submitters),
        '初始提交'
      )

      if (ticketData.status !== '新建') {
        const version2Clauses = generateClausesForTicket(
          ticketId,
          2,
          ticketData.contract_type,
          ticketData.status,
          ticketData.assignee
        )

        for (const clause of version2Clauses) {
          insertClause.run(
            clause.id,
            clause.ticket_id,
            clause.version,
            clause.clause_index,
            clause.clause_title,
            clause.clause_content,
            clause.is_required,
            clause.risk_level,
            clause.review_opinion,
            clause.responsible_party,
            clause.clause_status,
            clause.reviewed_at,
            clause.reviewer
          )
        }

        const version2Snapshot = JSON.stringify(version2Clauses.map(c => ({
          clause_index: c.clause_index,
          clause_title: c.clause_title,
          clause_content: c.clause_content,
          is_required: c.is_required,
          risk_level: c.risk_level,
          review_opinion: c.review_opinion,
          responsible_party: c.responsible_party,
          clause_status: c.clause_status,
        })))

        insertVersion.run(
          uuidv4(),
          ticketId,
          2,
          version2Snapshot,
          now,
          randomItem(submitters),
          '根据审阅意见修改后重新提交'
        )
      }

      if (ticketData.status === '已退回') {
        insertReturnRecord.run(
          uuidv4(),
          ticketId,
          2,
          '部分条款风险等级过高，需修改后重新提交',
          now,
          '王法务'
        )
      }

      if (ticketData.status === '已归档') {
        const version3Clauses = generateClausesForTicket(
          ticketId,
          3,
          ticketData.contract_type,
          ticketData.status,
          ticketData.assignee
        )

        for (const clause of version3Clauses) {
          insertClause.run(
            clause.id,
            clause.ticket_id,
            clause.version,
            clause.clause_index,
            clause.clause_title,
            clause.clause_content,
            clause.is_required,
            clause.risk_level,
            clause.review_opinion,
            clause.responsible_party,
            clause.clause_status,
            clause.reviewed_at,
            clause.reviewer
          )
        }

        const version3Snapshot = JSON.stringify(version3Clauses.map(c => ({
          clause_index: c.clause_index,
          clause_title: c.clause_title,
          clause_content: c.clause_content,
          is_required: c.is_required,
          risk_level: c.risk_level,
          review_opinion: c.review_opinion,
          responsible_party: c.responsible_party,
          clause_status: c.clause_status,
        })))

        insertVersion.run(
          uuidv4(),
          ticketId,
          3,
          version3Snapshot,
          now,
          randomItem(submitters),
          '退回修改后最终版本'
        )
      }
    }
  })

  transaction()
}
