import { Temporal } from '@js-temporal/polyfill';
import { BadRequestException } from '@nestjs/common';

export const MINUTO_MS = 60_000;

export function dataCalendario(valor: string) {
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw new RangeError();
    const dia = Temporal.PlainDate.from(valor);
    if (dia.year < 1000 || dia.year >= 9999) throw new RangeError();
    return dia;
  } catch {
    throw new BadRequestException(
      'Informe uma data válida no formato AAAA-MM-DD',
    );
  }
}

export function interpretarInstante(valor: string) {
  try {
    const inicio = new Date(Temporal.Instant.from(valor).epochMilliseconds);
    if (inicio.getUTCFullYear() < 1000 || inicio.getUTCFullYear() >= 9999)
      throw new RangeError();
    return inicio;
  } catch {
    throw new BadRequestException(
      'Informe o início com data, hora e fuso explícito',
    );
  }
}

export function dataNoFuso(instante: Date, fusoHorario: string) {
  return Temporal.Instant.fromEpochMilliseconds(instante.getTime())
    .toZonedDateTimeISO(fusoHorario)
    .toPlainDate();
}

export function instanteLocal(
  dia: Temporal.PlainDate,
  fusoHorario: string,
  hora?: string,
) {
  const data =
    hora === undefined
      ? dia.toZonedDateTime(fusoHorario)
      : dia.toZonedDateTime({ timeZone: fusoHorario, plainTime: hora });
  return new Date(data.epochMilliseconds);
}

export function expediente(dia: Temporal.PlainDate, fusoHorario: string) {
  return {
    abertura: instanteLocal(dia, fusoHorario, '09:00'),
    fechamento: instanteLocal(dia, fusoHorario, '18:00'),
  };
}

export function horaNoFuso(instante: Date, fusoHorario: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: fusoHorario,
    hour: '2-digit',
    minute: '2-digit',
  }).format(instante);
}
