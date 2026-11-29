import { describe, expect, it } from 'vitest'
import { parseFillupCsv } from './csv'

describe('parseFillupCsv', () => {
  it('parses ISO dates and plain numbers', () => {
    const rows = parseFillupCsv('Date,Odometer,Cost,Gallons\n2024-03-01,12000,40.50,10.1\n')
    expect(rows).toEqual([{ date: '2024-03-01', odometer: '12000', cost: '40.50', gallons: '10.1' }])
  })

  it('parses Apple Numbers style "Jun 8, 2012" dates', () => {
    const rows = parseFillupCsv('Date,Odometer,Cost,Gallons\n"Jun 8, 2012",500,30,10\n')
    expect(rows[0].date).toBe('2012-06-08')
  })

  it('strips $ and thousands separators from currency and odometer', () => {
    const csv = 'Date,Odometer,Cost,Gallons\n2024-03-01,"12,345","$1,234.56", 10.5 \n'
    expect(parseFillupCsv(csv)[0]).toMatchObject({ odometer: '12345', cost: '1234.56', gallons: '10.5' })
  })

  it('accepts lowercase and whitespace-padded headers', () => {
    const rows = parseFillupCsv(' date , odometer ,cost,gallons\n2024-03-01,100,10,2\n')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ date: '2024-03-01', odometer: '100' })
  })

  it('drops rows with missing or invalid dates and missing odometer', () => {
    const csv = [
      'Date,Odometer,Cost,Gallons',
      'not a date,100,10,2',
      ',200,10,2',
      '2024-03-01,,10,2',
      '2024-03-02,300,10,2',
    ].join('\n')
    expect(parseFillupCsv(csv).map(r => r.odometer)).toEqual(['300'])
  })

  it('keeps odometer-only rows (blank cost/gallons) for the mileage baseline', () => {
    const rows = parseFillupCsv('Date,Odometer,Cost,Gallons\n2024-01-01,9000,,\n')
    expect(rows).toEqual([{ date: '2024-01-01', odometer: '9000', cost: '', gallons: '' }])
  })

  it('sorts rows by date ascending across mixed date formats', () => {
    const csv = [
      'Date,Odometer,Cost,Gallons',
      '2024-03-01,300,10,2',
      '"Jan 15, 2024",100,10,2',
      '2024-02-01,200,10,2',
    ].join('\n')
    expect(parseFillupCsv(csv).map(r => r.date)).toEqual(['2024-01-15', '2024-02-01', '2024-03-01'])
  })

  it('skips blank lines', () => {
    const rows = parseFillupCsv('Date,Odometer,Cost,Gallons\n\n2024-03-01,100,10,2\n\n')
    expect(rows).toHaveLength(1)
  })
})
