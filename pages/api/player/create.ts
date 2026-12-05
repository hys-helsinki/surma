import { PlayerTitle } from "../../../lib/constants";
import prisma from "../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import sendEmail from "../../../lib/ses_mailer";
import { Prisma } from "@prisma/client";
import { getServerSession, Session } from "next-auth";
import { authConfig } from "../auth/[...nextauth]";

type PlayerFormData = {
  userId: string;
  tournamentId: string;
  alias: string;
  address: string;
  learningInstitution?: string;
  eyeColor?: string;
  hair?: string;
  height?: string;
  other?: string;
  safetyNotes?: string;
  calendar?: object;
  title?: PlayerTitle;
};

export default async function create(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "POST") {
    const session: Session = await getServerSession(req, res, authConfig);
    if (!session?.user?.id) {
      return res.status(401).json({ message: "unauthorized" });
    }

    const rawLocale = ((req.query.locale as string) || "").toLowerCase();
    let locale: "fi" | "en";
    if (!rawLocale) {
      locale = "fi";
    } else if (rawLocale === "fi" || rawLocale.startsWith("fi-")) {
      locale = "fi";
    } else if (rawLocale === "en" || rawLocale.startsWith("en-")) {
      locale = "en";
    } else {
      locale = "en";
    }
    const playerData: PlayerFormData = JSON.parse(req.body);
    if (playerData.userId !== session.user.id) {
      return res.status(403).json({ message: "forbidden" });
    }
    try {
      const user = await prisma.user.findFirst({
        where: {
          id: {
            equals: playerData.userId
          }
        },
        include: {
          tournament: true
        }
      });

      if (!user) return res.status(400).json({ message: "user not found" });

      const team = user.teamId ? { connect: { id: user.teamId } } : {};

      const createdPlayer = await prisma.player.create({
        data: {
          user: { connect: { id: session.user.id } },
          tournament: { connect: { id: session.user.tournamentId } },
          alias: playerData.alias,
          address: playerData.address,
          learningInstitution: playerData.learningInstitution,
          eyeColor: playerData.eyeColor,
          hair: playerData.hair,
          height: playerData.height,
          other: playerData.other,
          safetyNotes: playerData.safetyNotes,
          calendar: playerData.calendar,
          title: playerData.title,
          lastVisit: new Date(),
          team
        }
      });

      // Päivitetään pelaajan ammattilaistitteli suoraan pelaajan etunimeen niin sitten sitä ei tarvitse lisätä koodissa jokaiseen paikkaan
      // Helpottaa varsinkin tuomaristonäkymän koodaamista
      await prisma.user.update({
        where: {
          id: playerData.userId
        },
        data: {
          firstName: playerData.title
            ? `${playerData.title} ${user.firstName}`
            : user.firstName
        }
      });

      const emailTitleFi = `Kiitos ilmoittautumisestasi salamurhaturnaukseen ${user.tournament.name}!`;
      const emailBodyFi = `Kiitos ilmoittautumisestasi! Tuomaristo tarkistaa tietosi vielä ennen pelin alkua, ja saat sähköpostitse vahvistusviestin, kun ilmoittautumisesi on hyväksytty. Tuomaristo ottaa erikseen yhteyttä, mikäli antamiasi tietoja pitää täydentää tai muokata.\n\nTämä on automaattinen vahvistusviesti. Älä vastaa tähän viestiin. Tuomaristo vastaa peliin liittyviin viesteihin osoitteessa tuomaristo@salamurhaajat.net.`;

      const emailTitleEn = `Thank you for registering for the ${user.tournament.name} assassination tournament!`;
      const emailBodyEn = `Thank you for registering! The umpires will review your information before the game starts, and you will receive a confirmation email once your registration has been accepted. The umpires will contact you separately if any of the information you provided needs to be supplemented or modified.\n\nThis is an automatic confirmation message. Please do not reply to this message. The umpires answers messages related to the game at tuomaristo@salamurhaajat.net`;

      await sendEmail(
        "surma@salamurhaajat.net",
        user.email,
        locale === "fi" ? emailTitleFi : emailTitleEn,
        locale === "fi" ? emailBodyFi : emailBodyEn
      );

      return res.status(200).json({ player: createdPlayer });
    } catch (e) {
      console.log(e);
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        res.status(400).json({ message: "invalid data" });
      } else {
        res
          .status(500)
          .json({ message: e instanceof Error ? e.message : "unknown error" });
      }
    }
  }
}
