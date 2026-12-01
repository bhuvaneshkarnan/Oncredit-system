import { NextRequest, NextResponse } from 'next/server';

const TEMPLATES: Record<string, { filename: string; csv: string }> = {
  tally: {
    filename: 'boldlabs_tally_template.csv',
    csv: [
      'Date,Ref. No.,Party Name,Phone,Pending Amount,Salesman',
      '14-Nov-26,INV-1042,Sri Murugan Stores,9876543210,"48,200.00 Dr",Senthil',
      '20-Nov-26,INV-1088,Anbu Super Market,9443123456,"1,15,500.00 Dr",Ravi',
    ].join('\n'),
  },
  busy: {
    filename: 'boldlabs_busy_template.csv',
    csv: [
      'Customer Name,Mobile,Invoice No,Invoice Date,Due Date,Amount,Paid,Salesman,Area',
      'Sri Murugan Stores,9876543210,B-204,14-11-2026,14-12-2026,50000,1800,Senthil,Anna Nagar',
    ].join('\n'),
  },
  marg: {
    filename: 'boldlabs_marg_template.csv',
    csv: [
      'Party Name,Mobile No,Bill No,Bill Date,Due Date,Net Amount,Received,Salesman',
      'Sri Murugan Stores,9876543210,M-501,14-11-2026,29-11-2026,24500,0,Senthil',
    ].join('\n'),
  },
  vyapar: {
    filename: 'boldlabs_vyapar_template.csv',
    csv: [
      'Party,Phone,Invoice Number,Date,Due Date,Total,Paid,Salesperson',
      'Sri Murugan Stores,9876543210,V-91,14/11/2026,14/12/2026,32000,12000,Senthil',
    ].join('\n'),
  },
};

export async function GET(req: NextRequest) {
  const erp = (req.nextUrl.searchParams.get('erp') ?? 'tally').toLowerCase();
  const tpl = TEMPLATES[erp] ?? TEMPLATES.tally;

  return new NextResponse(tpl.csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${tpl.filename}"`,
    },
  });
}
