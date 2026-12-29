import prisma from "../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import sendEmail from "../../../lib/ses_mailer";
import { Prisma } from "@prisma/client";

export default async function create(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "POST") {
    try {
      const playerData = JSON.parse(req.body);
      const isNonEmptyString = (v: unknown): v is string =>
        typeof v === "string" && v.trim().length > 0;

      if (!playerData || typeof playerData !== "object")
        return res.status(400).json({ message: "invalid request body" });
      if (!isNonEmptyString(playerData.tournamentId))
        return res.status(400).json({ message: "invalid tournamentId" });
      if (!isNonEmptyString(playerData.firstName))
        return res.status(400).json({ message: "invalid firstName" });
      if (!isNonEmptyString(playerData.lastName))
        return res.status(400).json({ message: "invalid lastName" });
      if (!isNonEmptyString(playerData.email))
        return res.status(400).json({ message: "invalid email" });
      if (!isNonEmptyString(playerData.phone))
        return res.status(400).json({ message: "invalid phone" });
      if (
        playerData.language !== undefined &&
        !["FI", "EN"].includes(playerData.language)
      )
        return res.status(400).json({ message: "invalid language" });
      const tournament = await prisma.tournament.findFirst({
        where: {
          id: {
            equals: playerData.tournamentId
          }
        }
      });

      if (!tournament)
        return res.status(400).json({ message: "tournament not found" });
      const user = await prisma.user.create({
        data: {
          firstName: playerData.firstName,
          lastName: playerData.lastName,
          email: playerData.email.trim().toLowerCase(), // normalize user email for next-auth
          phone: playerData.phone,
          language: playerData.language,
          tournament: { connect: { id: playerData.tournamentId } }
        }
      });

      const playerUrl = `${process.env.BASE_URL}/tournaments/${playerData.tournamentId}/users/${user.id}`;
      await sendEmail(
        "surma@salamurhaajat.net",
        "tuomaristo@salamurhaajat.net",
        `${tournament.name}: Uusi ilmoittautuminen (${user.firstName} ${user.lastName})`,
        `${user.firstName} ${user.lastName} ilmoittautui mukaan turnaukseen ${tournament.name}.\n\n${playerUrl}`
      );
      res.status(201).json(user);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2002") {
          res.status(409).json({ message: "Email already exists" });
        } else {
          console.log(e);
          res.status(500).json({ message: e.message });
        }
      } else {
        console.log(e);
        res
          .status(500)
          .json({ message: e instanceof Error ? e.message : "Unknown error" });
      }
    }
  }
}
